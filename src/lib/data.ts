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
import { completionShares, doneEntryId } from './points'
import { nextDue } from './repeat'
import { todayISO } from './dates'
import type { Household, PointEntry, Task, TaskInput } from './types'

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

export function usePoints(householdId: string | null | undefined) {
  const [entries, setEntries] = useState<PointEntry[] | null>(null)
  useEffect(() => {
    if (!db || !householdId) return
    return listenWithRetry((onError) =>
      onSnapshot(
        collection(db!, 'households', householdId, 'points'),
        { includeMetadataChanges: true },
        (snap) =>
          setEntries(
            snap.docs.map((d) => {
              const data = d.data({ serverTimestamps: 'estimate' })
              return { ...data, id: d.id, at: data.at?.toMillis?.() ?? Date.now() } as PointEntry
            }),
          ),
        onError,
      ),
    )
  }, [householdId])
  return entries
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

export async function saveLevelTitles(householdId: string, titles: string[]) {
  if (!db) return
  await updateDoc(doc(db, 'households', householdId), { levelTitles: titles.map((t) => t.trim().slice(0, 20)) })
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
const pointsCol = (hid: string) => collection(db!, 'households', hid, 'points')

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

/**
 * Tick or untick a job. Ticking writes the points it earns to the ledger in the same
 * batch; unticking deletes them again. Points stay put if the job is later edited or deleted.
 * Ticking a repeating job also makes its next round (quietly: no 「新增」 notification);
 * unticking takes that round back if it is still open. Returns the next round's id, if any.
 */
export async function toggleTask(hid: string, task: Task, uid: string, members: string[], next?: Task) {
  const done = !task.done
  const batch = writeBatch(db!)
  const update: Record<string, unknown> = {
    done,
    doneAt: done ? serverTimestamp() : null,
    doneBy: done ? uid : null,
  }
  if (done) {
    for (const s of completionShares(task, members, uid)) {
      batch.set(doc(pointsCol(hid), doneEntryId(task.id, s.uid)), {
        uid: s.uid,
        amount: s.amount,
        kind: 'done',
        taskId: task.id,
        title: task.title,
        at: serverTimestamp(),
      })
    }
    if (task.repeat) {
      const ref = doc(tasksCol(hid))
      batch.set(ref, {
        title: task.title,
        note: task.note,
        assignee: task.assignee,
        size: task.size ?? 'm',
        repeat: task.repeat,
        dueDate: nextDue(task.repeat, task.dueDate, todayISO()),
        done: false,
        doneAt: null,
        doneBy: null,
        createdBy: uid,
        createdAt: serverTimestamp(),
      })
      update.nextId = ref.id
    }
  } else {
    for (const m of members) batch.delete(doc(pointsCol(hid), doneEntryId(task.id, m)))
    if (task.nextId) {
      if (next && !next.done) batch.delete(doc(tasksCol(hid), task.nextId))
      update.nextId = null
    }
  }
  batch.update(doc(tasksCol(hid), task.id), update)
  await batch.commit()
}

export function deleteTask(hid: string, id: string) {
  return deleteDoc(doc(tasksCol(hid), id))
}
