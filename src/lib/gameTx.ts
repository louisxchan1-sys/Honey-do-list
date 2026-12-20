// 小遊戲 Firestore 讀寫。收 db 做參數，等規則測試可以用模擬器嘅 db 行同一段 code。
import {
  collection, doc, getDoc, runTransaction, serverTimestamp, updateDoc, writeBatch, type Firestore,
} from 'firebase/firestore'
import { matchTitle, rng, stakeTask, type GameChoice, type Match, type MatchPatch, type Mode, type Stake, pickGames } from './games.ts'

export const matchesCol = (db: Firestore, hid: string) => collection(db, 'households', hid, 'matches')
export const matchRef = (db: Firestore, hid: string, id: string) => doc(matchesCol(db, hid), id)

export interface NewMatch { choice: GameChoice | 'draw'; mode: Mode; bestOf: 3 | 5; stake: Stake }

/** 開一場：比賽文件同聊天室邀請卡一齊寫。 */
export async function createMatch(db: Firestore, hid: string, me: string, partner: string, cfg: NewMatch) {
  const seed = Math.floor(Math.random() * 2 ** 31)
  const coop = cfg.choice === 'draw'
  const ref = doc(matchesCol(db, hid))
  const batch = writeBatch(db)
  batch.set(ref, {
    kind: coop ? 'coop' : 'versus',
    games: coop ? ['draw'] : pickGames(cfg.choice as GameChoice, cfg.mode, rng(seed)),
    mode: cfg.mode, bestOf: cfg.bestOf, players: [me, partner], createdBy: me,
    stake: coop ? { kind: 'none' } : cfg.stake, accepted: [me], status: 'pending', seed, round: 0, rounds: {},
    turnAt: null, cancelVotes: [], winner: null, endReason: null, endedAt: null, stakeResult: null, score: 0,
    hb: {}, live: {}, createdAt: serverTimestamp(),
  })
  batch.set(doc(collection(db, 'households', hid, 'messages')), {
    from: me, text: '', taskId: null, matchId: ref.id, unsent: false, reactions: {}, createdAt: serverTimestamp(),
  })
  await batch.commit()
  return ref.id
}

/**
 * 讀最新 → 計改動 → 寫返，全部喺一個 transaction。完場嗰下同時派輸家待辦（固定 id）同出結果卡。
 * 雙方同時結算：Firestore 會令其中一個重試，重試時見到已完場，change 回傳 null，乜都唔寫。
 * 規則亦唔准再改已完場嘅比賽，所以戰績同待辦只會有一次。
 */
export async function updateMatch(db: Firestore, hid: string, id: string, me: string, change: (m: Match) => MatchPatch | null) {
  try {
    return await settle(db, hid, id, me, change)
  } catch (e) {
    // 另一邊啱啱完咗場：規則拒絕寫已完場嘅比賽。當作冇嘢做，唔報錯。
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
        tx.set(doc(db, 'households', hid, 'tasks', task.id), {
          title: task.title, note: task.note, assignee: task.assignee, dueDate: null, urgent: false, repeat: null,
          seenBy: [me], done: false, doneAt: null, doneBy: null, createdBy: me, createdAt: serverTimestamp(),
        })
      }
      tx.set(doc(db, 'households', hid, 'messages', `game_${id}`), {
        from: me, text: '', taskId: task?.id ?? null, matchId: id, unsent: false, reactions: {}, createdAt: serverTimestamp(),
      })
    }
    return after
  })
}

/** 即時對戰心跳（伺服器時間），60 秒冇就當斷線。 */
export const heartbeat = (db: Firestore, hid: string, id: string, me: string) =>
  updateDoc(matchRef(db, hid, id), { [`hb.${me}`]: serverTimestamp() })

/** 即時同步顯示對方分數（唔計勝負，交分先計）。 */
export const liveScore = (db: Firestore, hid: string, id: string, me: string, round: number, score: number) =>
  updateDoc(matchRef(db, hid, id), { [`live.${me}`]: { r: round, s: score } })

export { matchTitle }
