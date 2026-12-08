import { useEffect, useState } from 'react'
import { onAuthStateChanged, type User } from 'firebase/auth'
import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore'
import { auth, db } from './firebase'
import type { Household, Task, TaskInput } from './types'

/* ---------- Hooks ---------- */

export function useAuthUser() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  useEffect(() => (auth ? onAuthStateChanged(auth, setUser) : undefined), [])
  return user // undefined = still loading
}

/** The household id stored on the user's profile, or null if they have none yet. */
export function useHouseholdId(uid: string | undefined) {
  const [id, setId] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    if (!db || !uid) return
    return onSnapshot(doc(db, 'users', uid), (snap) => {
      setId((snap.data()?.householdId as string | undefined) ?? null)
    })
  }, [uid])
  return id
}

/**
 * Subscribe with automatic retry. Right after creating or joining a household the
 * local cache runs ahead of the server, so the first listen can be refused by the
 * security rules; an errored listener is dead, so we start a fresh one.
 */
function listenWithRetry(start: (onError: (e: Error) => void) => () => void) {
  let unsub: (() => void) | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let delay = 500
  const run = () => {
    unsub = start((e) => {
      console.warn('listener error, retrying', e.message)
      unsub?.()
      timer = setTimeout(run, delay)
      delay = Math.min(delay * 2, 10000)
    })
  }
  run()
  return () => {
    clearTimeout(timer)
    unsub?.()
  }
}

export function useHousehold(id: string | null | undefined) {
  const [household, setHousehold] = useState<Household | null>(null)
  useEffect(() => {
    if (!db || !id) return
    return listenWithRetry((onError) =>
      onSnapshot(
        doc(db!, 'households', id),
        (snap) => setHousehold(snap.exists() ? ({ id: snap.id, ...snap.data() } as Household) : null),
        onError,
      ),
    )
  }, [id])
  return household
}

export function useTasks(householdId: string | null | undefined) {
  const [tasks, setTasks] = useState<Task[] | null>(null)
  useEffect(() => {
    if (!db || !householdId) return
    const q = query(collection(db, 'households', householdId, 'tasks'), orderBy('createdAt', 'desc'))
    // includeMetadataChanges keeps the UI instant on local writes while offline.
    return listenWithRetry((onError) =>
      onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snap) => setTasks(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Task)),
        onError,
      ),
    )
  }, [householdId])
  return tasks
}

/* ---------- Household ---------- */

function newInviteCode() {
  return String(Math.floor(100000 + Math.random() * 900000))
}

export async function createHousehold(user: User) {
  if (!db) throw new Error('Firebase 未設定')
  const ref = doc(collection(db, 'households'))
  const code = newInviteCode()
  const batch = writeBatch(db)
  batch.set(ref, {
    members: [user.uid],
    memberNames: { [user.uid]: displayName(user) },
    inviteCode: code,
    createdAt: serverTimestamp(),
  })
  batch.set(doc(db, 'invites', code), { householdId: ref.id, createdBy: user.uid })
  batch.set(doc(db, 'users', user.uid), { householdId: ref.id, joinCode: code }, { merge: true })
  await batch.commit()
}

export async function joinHousehold(user: User, code: string) {
  if (!db) throw new Error('Firebase 未設定')
  const invite = await getDoc(doc(db, 'invites', code))
  if (!invite.exists()) throw new Error('找不到這個邀請碼，請再檢查一次。')
  const householdId = invite.data().householdId as string
  const batch = writeBatch(db)
  // The security rules check joinCode on the user doc against the invite.
  batch.set(doc(db, 'users', user.uid), { householdId, joinCode: code }, { merge: true })
  batch.update(doc(db, 'households', householdId), {
    members: arrayUnion(user.uid),
    [`memberNames.${user.uid}`]: displayName(user),
  })
  try {
    await batch.commit()
  } catch (e) {
    console.error('join failed', e)
    throw new Error('加入失敗：這個家可能已經有兩位成員。')
  }
}

export async function renameMember(householdId: string, uid: string, name: string) {
  if (!db) return
  await updateDoc(doc(db, 'households', householdId), { [`memberNames.${uid}`]: name.trim() })
}

export async function setTogether(householdId: string, together: { startDate: string | null; photo: string | null }) {
  if (!db) return
  await updateDoc(doc(db, 'households', householdId), { together })
}

export async function ensureProfile(user: User) {
  if (!db) return
  await setDoc(doc(db, 'users', user.uid), { email: user.email ?? null }, { merge: true })
}

export function displayName(user: User) {
  return user.displayName?.split(' ')[0] || user.email?.split('@')[0] || '我'
}

/* ---------- Tasks ---------- */

const tasksCol = (hid: string) => collection(db!, 'households', hid, 'tasks')

export function addTask(hid: string, uid: string, input: TaskInput) {
  return addDoc(tasksCol(hid), {
    ...input,
    done: false,
    doneAt: null,
    doneBy: null,
    createdBy: uid,
    createdAt: serverTimestamp(),
  })
}

export function updateTask(hid: string, id: string, input: TaskInput) {
  return updateDoc(doc(tasksCol(hid), id), { ...input })
}

export function toggleTask(hid: string, task: Task, uid: string) {
  const done = !task.done
  return updateDoc(doc(tasksCol(hid), task.id), {
    done,
    doneAt: done ? serverTimestamp() : null,
    doneBy: done ? uid : null,
  })
}

export function deleteTask(hid: string, id: string) {
  return deleteDoc(doc(tasksCol(hid), id))
}
