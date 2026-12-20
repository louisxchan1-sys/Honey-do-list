// 小遊戲 hooks：綁定 app 個 db，再交俾 gameTx。
import { useEffect, useState } from 'react'
import { addDoc, collection, deleteDoc, doc, onSnapshot, serverTimestamp, type Timestamp } from 'firebase/firestore'
import { db } from './firebase'
import { createMatch, heartbeat, liveScore, matchesCol, updateMatch, type NewMatch } from './gameTx'
import { ASYNC_LIMIT_MS, expire, type Match, type MatchPatch } from './games'

/** Match 加埋即時用嘅心跳同即場分數（唔入規則邏輯）。 */
export type LiveMatch = Match & {
  hb?: Record<string, Timestamp | null>
  live?: Record<string, { r: number; s: number }>
}

export function useMatches(hid: string, me: string) {
  const [items, setItems] = useState<LiveMatch[] | null>(null)
  useEffect(() => {
    if (!db) return
    return onSnapshot(
      matchesCol(db, hid),
      (snap) => setItems(snap.docs.map((d) => ({ ...d.data({ serverTimestamps: 'estimate' }), id: d.id }) as LiveMatch)),
      (e) => console.error('matches listener', e),
    )
  }, [hid])
  // shortcut: 無雲端排程，任何一方開住應用程式時按最近限期清理。
  useEffect(() => {
    const pending = items?.filter(m => m.status === 'active' && m.mode === 'async' && m.turnAt !== null)
    if (!pending?.length) return
    const deadline = Math.min(...pending.map(m => m.turnAt!)) + ASYNC_LIMIT_MS
    const timer = setTimeout(() => {
      for (const m of pending) {
        if (expire(m, Date.now())) act(hid, m.id, me, x => expire(x, Date.now())).catch(console.error)
      }
    }, Math.max(1, deadline - Date.now() + 1))
    return () => clearTimeout(timer)
  }, [hid, me, items])
  return items
}

const wordsCol = (hid: string) => collection(db!, 'households', hid, 'gameWords')
export interface GameWord { id: string; word: string }

export function useGameWords(hid: string) {
  const [items, setItems] = useState<GameWord[]>([])
  useEffect(() => {
    if (!db) return
    return onSnapshot(wordsCol(hid), (snap) => setItems(snap.docs.map((d) => ({ id: d.id, word: d.data().word }))),
      (e) => console.error('words listener', e))
  }, [hid])
  return items
}

export const addWord = (hid: string, uid: string, word: string) =>
  addDoc(wordsCol(hid), { word, createdBy: uid, createdAt: serverTimestamp() })
export const deleteWord = (hid: string, id: string) => deleteDoc(doc(wordsCol(hid), id))

export const newMatch = (hid: string, me: string, partner: string, cfg: NewMatch) => createMatch(db!, hid, me, partner, cfg)
export const act = (hid: string, id: string, me: string, change: (m: Match) => MatchPatch | null) =>
  updateMatch(db!, hid, id, me, change)
export const beat = (hid: string, id: string, me: string) => heartbeat(db!, hid, id, me)
export const pushScore = (hid: string, id: string, me: string, round: number, score: number) =>
  liveScore(db!, hid, id, me, round, score)

/** 每 250ms 更新一次嘅時鐘。 */
export function useNow(ms = 250) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}
