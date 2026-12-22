// 小遊戲 Firestore 讀寫。接收 db 參數，方便規則測試以模擬器 db 執行同一段邏輯。
import {
  collection, deleteDoc, doc, getDoc, runTransaction, serverTimestamp, setDoc, updateDoc, writeBatch, type Firestore,
} from 'firebase/firestore'
import { galleryDocId, validateGalleryDraft, type GalleryDraft } from './draw.ts'
import { taskDoc } from './taskDoc.ts'
import {
  matchTitle, pickGames, rng, stakeTask,
  type BestOf, type Difficulty, type GameChoice, type Match, type MatchPatch, type Mode, type Stake,
} from './games.ts'
import type { PinballSnapshot } from './pinball.ts'

export const matchesCol = (db: Firestore, hid: string) => collection(db, 'households', hid, 'matches')
export const matchRef = (db: Firestore, hid: string, id: string) => doc(matchesCol(db, hid), id)
export const arenaRef = (db: Firestore, hid: string, mid: string, docId: string) =>
  doc(db, 'households', hid, 'matches', mid, 'arena', docId)
export const galleryCol = (db: Firestore, hid: string) => collection(db, 'households', hid, 'gallery')
export const galleryRef = (db: Firestore, hid: string, gid: string) => doc(galleryCol(db, hid), gid)

export interface NewMatch {
  choice: GameChoice | 'draw'
  /** 紙牌接龍可選 'versus'（同牌序對戰）或 'coop'（共用一局合作）；其餘遊戲自動決定。 */
  kind?: 'versus' | 'coop'
  mode: Mode
  bestOf: BestOf
  difficulty?: Difficulty
  stake: Stake
}

/** 開一場：比賽文件與聊天室邀請卡一併寫入。 */
export async function createMatch(db: Firestore, hid: string, me: string, partner: string, cfg: NewMatch) {
  const seed = Math.floor(Math.random() * 2 ** 31)
  const coop = cfg.choice === 'draw' || (cfg.choice === 'klondike' && cfg.kind === 'coop')
  const difficulty: Difficulty = cfg.difficulty ?? 'standard'
  const games = cfg.choice === 'draw'
    ? ['draw']
    : coop
      ? ['klondike']
      : pickGames(cfg.choice as GameChoice, cfg.mode, rng(seed))
  const bestOf = cfg.choice === 'draw' ? 5 : coop ? 1 : cfg.bestOf
  const ref = doc(matchesCol(db, hid))
  const batch = writeBatch(db)
  batch.set(ref, {
    kind: coop ? 'coop' : 'versus',
    games,
    mode: cfg.mode,
    bestOf,
    difficulty,
    players: [me, partner],
    createdBy: me,
    stake: coop ? { kind: 'none' } : cfg.stake,
    accepted: [me],
    status: 'pending',
    seed,
    round: 0,
    rounds: {},
    turnAt: null,
    cancelVotes: [],
    winner: null,
    endReason: null,
    endedAt: null,
    stakeResult: null,
    score: 0,
    hb: {},
    live: {},
    createdAt: serverTimestamp(),
  })
  batch.set(doc(collection(db, 'households', hid, 'messages')), {
    from: me, text: '', taskId: null, matchId: ref.id, unsent: false, reactions: {}, createdAt: serverTimestamp(),
  })
  await batch.commit()
  return ref.id
}

/**
 * 讀最新 → 計算改動 → 寫回，全部於單一 transaction 完成。完場同時建立輸家待辦（固定 id）與結果卡。
 * 雙方同時結算時，Firestore 重試後見到已完場即回傳 null，確保戰績與待辦只建立一次。
 */
export async function updateMatch(db: Firestore, hid: string, id: string, me: string, change: (m: Match) => MatchPatch | null) {
  try {
    return await settle(db, hid, id, me, change)
  } catch (e) {
    if ((e as { code?: string }).code !== 'permission-denied') throw e
    const snap = await getDoc(matchRef(db, hid, id))
    if (snap.exists() && !['pending', 'active'].includes(snap.data().status)) return null
    throw e
  }
}

function settle(db: Firestore, hid: string, id: string, me: string, change: (m: Match) => MatchPatch | null) {
  return runTransaction(db, async (tx) => {
    const ref = matchRef(db, hid, id)
    const snap = await tx.get(ref)
    if (!snap.exists()) return null
    const m = { ...(snap.data() as Omit<Match, 'id'>), id }
    const patch = change(m)
    if (!patch) return null
    tx.update(ref, patch)
    const after: Match = { ...m, ...patch }
    if (m.status === 'active' && after.status !== 'active') {
      const task = stakeTask(after)
      if (task) {
        tx.set(doc(db, 'households', hid, 'tasks', task.id), taskDoc(me, {
          title: task.title, note: task.note, assignee: task.assignee, dueDate: null, urgent: false, repeat: null,
        }))
      }
      tx.set(doc(db, 'households', hid, 'messages', `game_${id}`), {
        from: me, text: '', taskId: task?.id ?? null, matchId: id, unsent: false, reactions: {}, createdAt: serverTimestamp(),
      })
    }
    return after
  })
}

/** 即時對戰心跳（伺服器時間），60 秒無回應則判斷線。 */
export const heartbeat = (db: Firestore, hid: string, id: string, me: string) =>
  updateDoc(matchRef(db, hid, id), { [`hb.${me}`]: serverTimestamp() })

/** 即時同步顯示對方分數（不作勝負依據，以交分為準）。 */
export const liveScore = (db: Firestore, hid: string, id: string, me: string, round: number, score: number) =>
  updateDoc(matchRef(db, hid, id), { [`live.${me}`]: { r: round, s: score } })

/** 彈球即時物理：Host 寫入權威球台狀態快照。 */
export const writePinballState = (db: Firestore, hid: string, mid: string, snap: PinballSnapshot) =>
  setDoc(arenaRef(db, hid, mid, 'state'), snap)

export interface ArenaFlipperInput {
  r: number
  left: boolean
  right: boolean
  ts: number
}

/** 彈球即時控制：各玩家獨立寫入自己的擋板狀態，避免互相覆蓋。 */
export const writePinballInput = (db: Firestore, hid: string, mid: string, uid: string, input: ArenaFlipperInput) =>
  setDoc(arenaRef(db, hid, mid, `input_${uid}`), input)

export interface DrawLiveCanvas {
  r: number
  opsJson: string
  by: string
  ts: number
}

/** 你畫我猜即時畫布同步：節流寫入精簡筆觸與填色指令。 */
export const writeDrawLiveCanvas = (db: Firestore, hid: string, mid: string, payload: DrawLiveCanvas) =>
  setDoc(arenaRef(db, hid, mid, 'canvas'), payload)

/** 收藏作品至雙人畫廊（固定 doc id 避免重複建立）。 */
export async function saveGalleryItem(db: Firestore, hid: string, uid: string, draft: GalleryDraft) {
  const err = validateGalleryDraft(draft)
  if (err) throw new Error(err)
  const id = galleryDocId(draft.matchId, draft.roundIdx)
  await setDoc(galleryRef(db, hid, id), {
    ...draft,
    savedBy: uid,
    createdAt: serverTimestamp(),
  })
  return id
}

/** 自雙人畫廊刪除作品。 */
export const removeGalleryItem = (db: Firestore, hid: string, gid: string) =>
  deleteDoc(galleryRef(db, hid, gid))

export { matchTitle }
