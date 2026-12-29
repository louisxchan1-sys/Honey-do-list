// 小遊戲 hooks：綁定 app 的 db，交由 gameTx 讀寫並提供即時彈球 arena 訂閱。
import { useEffect, useState } from 'react'
import { addDoc, collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, where, type Timestamp } from 'firebase/firestore'
import { db } from './firebase'
import { feedPet } from './data'
import { listenWithRetry } from './listen'
import { notifyGame } from './push'
import {
  arenaRef, createMatch, galleryCol, heartbeat, liveScore, matchRef, matchesCol, removeGalleryItem, saveGalleryItem, updateMatch,
  writeDrawLiveCanvas, writePinballInput, writePinballState,
  type ArenaFlipperInput, type DrawLiveCanvas, type NewMatch,
} from './gameTx'
import type { GalleryDraft, GalleryItem } from './draw'
import { ASYNC_LIMIT_MS, expire, type Match, type MatchPatch } from './games'
import type { PinballSnapshot } from './pinball'

/** Match 附加即時心跳與即場分數（不進入純規則邏輯）。 */
export type LiveMatch = Match & {
  hb?: Record<string, Timestamp | null>
  live?: Record<string, { r: number; s: number }>
}

function useExpireWatcher(hid: string, me: string, items: LiveMatch[] | null) {
  useEffect(() => {
    const pending = items?.filter((m) => m.status === 'active' && m.mode === 'async' && m.turnAt !== null)
    if (!pending?.length) return
    const deadline = Math.min(...pending.map((m) => m.turnAt!)) + ASYNC_LIMIT_MS
    const timer = setTimeout(() => {
      for (const m of pending) {
        if (expire(m, Date.now())) act(hid, m.id, me, (x) => expire(x, Date.now())).catch(console.error)
      }
    }, Math.max(1, deadline - Date.now() + 1))
    return () => clearTimeout(timer)
  }, [hid, me, items])
}

/** 僅訂閱進行中／待接受對局（供首頁頂層使用，避免每次開 App 下載所有歷史筆觸與棋局）。 */
export function useActiveMatches(hid: string, me: string) {
  const [items, setItems] = useState<LiveMatch[] | null>(null)
  useEffect(() => {
    if (!db || !hid) return
    const q = query(matchesCol(db, hid), where('status', 'in', ['pending', 'active']))
    return listenWithRetry((onError) =>
      onSnapshot(
        q,
        (snap) => setItems(snap.docs.map((d) => ({ ...d.data({ serverTimestamps: 'estimate' }), id: d.id }) as LiveMatch)),
        onError,
      ),
    )
  }, [hid])
  useExpireWatcher(hid, me, items)
  return items
}

/** 訂閱單一對局（供聊天室歷史結果卡按需讀取）。 */
export function useMatch(hid: string, id: string | null) {
  const [state, setState] = useState<{ id: string; value: LiveMatch | null } | null>(null)
  useEffect(() => {
    if (!db || !hid || !id) return
    return listenWithRetry((onError) =>
      onSnapshot(
        matchRef(db!, hid, id),
        (snap) => setState({ id, value: snap.exists() ? ({ ...snap.data({ serverTimestamps: 'estimate' }), id: snap.id } as LiveMatch) : null }),
        onError,
      ),
    )
  }, [hid, id])
  if (!id) return null
  return state?.id === id ? state.value : undefined
}

/** 完整對局紀錄（僅進入小遊戲大廳時按需訂閱）。 */
export function useMatches(hid: string, me: string) {
  const [items, setItems] = useState<LiveMatch[] | null>(null)
  useEffect(() => {
    if (!db || !hid) return
    return listenWithRetry((onError) =>
      onSnapshot(
        matchesCol(db!, hid),
        (snap) => setItems(snap.docs.map((d) => ({ ...d.data({ serverTimestamps: 'estimate' }), id: d.id }) as LiveMatch)),
        onError,
      ),
    )
  }, [hid])
  useExpireWatcher(hid, me, items)
  return items
}

const wordsCol = (hid: string) => collection(db!, 'households', hid, 'gameWords')
export interface GameWord { id: string; word: string }

export function useGameWords(hid: string) {
  const [items, setItems] = useState<GameWord[]>([])
  useEffect(() => {
    if (!db || !hid) return
    return listenWithRetry((onError) =>
      onSnapshot(wordsCol(hid), (snap) => setItems(snap.docs.map((d) => ({ id: d.id, word: d.data().word }))), onError),
    )
  }, [hid])
  return items
}

export const addWord = (hid: string, uid: string, word: string) =>
  addDoc(wordsCol(hid), { word, createdBy: uid, createdAt: serverTimestamp() })
export const deleteWord = (hid: string, id: string) => deleteDoc(doc(wordsCol(hid), id))

export const newMatch = (hid: string, me: string, partner: string, cfg: NewMatch) =>
  createMatch(db!, hid, me, partner, cfg).then((id) => {
    void notifyGame(hid, id, 'invite')
    return id
  })
export const act = (hid: string, id: string, me: string, change: (m: Match) => MatchPatch | null) => {
  let wasPending = false
  return updateMatch(db!, hid, id, me, (m) => {
    wasPending = m.status === 'pending'
    return change(m)
  }).then((after) => {
    if (wasPending && after?.status === 'active') {
      void notifyGame(hid, id, 'accepted')
    }
    if (after?.status === 'done' && after.endReason === 'normal') {
      void feedPet(hid, 'game')
    }
    return after
  })
}
export const beat = (hid: string, id: string, me: string) => heartbeat(db!, hid, id, me)
export const pushScore = (hid: string, id: string, me: string, round: number, score: number) =>
  liveScore(db!, hid, id, me, round, score)

export const pushPinballState = (hid: string, mid: string, snap: PinballSnapshot) =>
  writePinballState(db!, hid, mid, snap)

export const pushPinballInput = (hid: string, mid: string, me: string, input: ArenaFlipperInput) =>
  writePinballInput(db!, hid, mid, me, input)

/** 訂閱彈球房主同步的物理狀態。 */
export function usePinballArenaState(hid: string, mid: string, enabled: boolean) {
  const [snap, setSnap] = useState<PinballSnapshot | null>(null)
  useEffect(() => {
    if (!db || !enabled) return
    return listenWithRetry((onError) =>
      onSnapshot(
        arenaRef(db!, hid, mid, 'state'),
        (d) => { if (d.exists()) setSnap(d.data() as PinballSnapshot) },
        onError,
      ),
    )
  }, [hid, mid, enabled])
  return snap
}

/** 訂閱對方即時擋板按鍵狀態。 */
export function usePinballOppInput(hid: string, mid: string, oppUid: string, enabled: boolean) {
  const [input, setInput] = useState<ArenaFlipperInput | null>(null)
  useEffect(() => {
    if (!db || !enabled || !oppUid) return
    return listenWithRetry((onError) =>
      onSnapshot(
        arenaRef(db!, hid, mid, `input_${oppUid}`),
        (d) => { if (d.exists()) setInput(d.data() as ArenaFlipperInput) },
        onError,
      ),
    )
  }, [hid, mid, oppUid, enabled])
  return input
}

export const pushDrawLiveCanvas = (hid: string, mid: string, payload: DrawLiveCanvas) =>
  writeDrawLiveCanvas(db!, hid, mid, payload)

/** 訂閱你畫我猜即時畫布串流。 */
export function useDrawLiveCanvas(hid: string, mid: string, enabled: boolean) {
  const [live, setLive] = useState<DrawLiveCanvas | null>(null)
  useEffect(() => {
    if (!db || !enabled) return
    return listenWithRetry((onError) =>
      onSnapshot(
        arenaRef(db!, hid, mid, 'canvas'),
        (d) => { if (d.exists()) setLive(d.data() as DrawLiveCanvas) },
        onError,
      ),
    )
  }, [hid, mid, enabled])
  return live
}

/** 訂閱家庭「雙人畫廊」收藏列表（依最新排序）。 */
export function useGallery(hid: string) {
  const [items, setItems] = useState<GalleryItem[]>([])
  useEffect(() => {
    if (!db || !hid) return
    return listenWithRetry((onError) =>
      onSnapshot(
        galleryCol(db!, hid),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ ...(d.data({ serverTimestamps: 'estimate' }) as Omit<GalleryItem, 'id'>), id: d.id }))
            .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0))
          setItems(list)
        },
        onError,
      ),
    )
  }, [hid])
  return items
}

export const addToGallery = (hid: string, uid: string, draft: GalleryDraft) =>
  saveGalleryItem(db!, hid, uid, draft)

export const deleteGalleryItem = (hid: string, gid: string) =>
  removeGalleryItem(db!, hid, gid)

/** 每 ms 毫秒更新一次的時鐘。 */
export function useNow(ms = 250) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}
