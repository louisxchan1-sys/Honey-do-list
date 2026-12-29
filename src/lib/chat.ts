import { useEffect, useState } from 'react'
import {
  addDoc,
  collection,
  deleteField,
  doc,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
} from 'firebase/firestore'
import { db } from './firebase'
import { listenWithRetry } from './listen'

/** 反應：對一條訊息加嘅表情，每人每條最多一個。 */
export const REACTIONS = ['❤️', '👍', '😂', '😮', '😢'] as const
export const MAX_TEXT = 1000

export interface Message {
  id: string
  from: string
  text: string
  /** 引用任務：被引用任務嘅 id。 */
  taskId: string | null
  /** 小遊戲邀請卡／結果卡。 */
  matchId?: string
  /** 收回：撤回後 text 清空、taskId 清走。 */
  unsent: boolean
  /** uid -> emoji */
  reactions: Record<string, string>
  /** null only for a brand-new message before the server has stamped it. */
  createdAt: Timestamp | null
}

/** 每位成員一份：讀到幾時（已讀）同幾時仲喺聊天室（推送用）。 */
export interface ChatRead {
  readAt?: Timestamp | null
  activeAt?: Timestamp | null
}

const messagesCol = (hid: string) => collection(db!, 'households', hid, 'messages')
const readDoc = (hid: string, uid: string) => doc(db!, 'households', hid, 'chatRead', uid)

/** The latest `msgLimit` messages, oldest first. Pending messages carry an estimated time. */
export function useMessages(hid: string, msgLimit = 300) {
  const [messages, setMessages] = useState<Message[] | null>(null)
  useEffect(() => {
    if (!db || !hid) return
    const q = query(messagesCol(hid), orderBy('createdAt'), limitToLast(msgLimit))
    return listenWithRetry((onError) =>
      onSnapshot(
        q,
        (snap) =>
          setMessages(
            snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }) as Message),
          ),
        onError,
      ),
    )
  }, [hid, msgLimit])
  return messages
}

export function useChatReads(hid: string) {
  const [reads, setReads] = useState<Record<string, ChatRead>>({})
  useEffect(() => {
    if (!db || !hid) return
    return listenWithRetry((onError) =>
      onSnapshot(
        collection(db!, 'households', hid, 'chatRead'),
        (snap) => {
          const next: Record<string, ChatRead> = {}
          snap.docs.forEach((d) => (next[d.id] = d.data({ serverTimestamps: 'estimate' }) as ChatRead))
          setReads(next)
        },
        onError,
      ),
    )
  }, [hid])
  return reads
}

const millis = (t: Timestamp | null | undefined) => t?.toMillis?.() ?? 0

/** Messages from the partner that arrived after this person last read the chat. */
export function unreadCount(messages: Message[] | null, me: string, myRead: ChatRead | undefined) {
  if (!messages) return 0
  const since = millis(myRead?.readAt)
  return messages.filter((m) => m.from !== me && !m.unsent && millis(m.createdAt) > since).length
}

/** The newest of my messages the partner has read: 「已讀」 goes under it. */
export function lastReadByPartner(messages: Message[], me: string, partnerRead: ChatRead | undefined) {
  const at = millis(partnerRead?.readAt)
  if (!at) return null
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (m.from === me && m.createdAt && millis(m.createdAt) <= at) return m.id
  }
  return null
}

export function sendMessage(hid: string, uid: string, text: string, taskId: string | null) {
  return addDoc(messagesCol(hid), {
    from: uid,
    text: text.slice(0, MAX_TEXT),
    taskId,
    unsent: false,
    reactions: {},
    createdAt: serverTimestamp(),
  })
}

export function unsendMessage(hid: string, id: string) {
  return updateDoc(doc(messagesCol(hid), id), { unsent: true, text: '', taskId: null, reactions: {} })
}

/** Set my reaction, or clear it with null. */
export function reactTo(hid: string, id: string, uid: string, emoji: string | null) {
  return updateDoc(doc(messagesCol(hid), id), { [`reactions.${uid}`]: emoji ?? deleteField() })
}

/** I am looking at the chat right now: everything so far is read, and no push is needed. */
export function markChatActive(hid: string, uid: string) {
  return setDoc(readDoc(hid, uid), { readAt: serverTimestamp(), activeAt: serverTimestamp() }, { merge: true })
}

/** I left the chat: pushes for new messages may resume. */
export function markChatInactive(hid: string, uid: string) {
  return setDoc(readDoc(hid, uid), { activeAt: null }, { merge: true })
}
