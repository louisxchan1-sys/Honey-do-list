import { taskDoc } from './taskDoc'
import { useEffect, useState } from 'react'
import { onAuthStateChanged, type User } from 'firebase/auth'
import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore'
import { auth, db } from './firebase'
import { listenWithRetry } from './listen'
import { nextDue } from './repeat'
import { todayISO } from './dates'
import {
  feed,
  newPet,
  normalizePetName,
  tryFeedSnack,
  tryPatPet,
  type FeedSource,
  type Outfit,
  type PetDoc,
  type PetId,
} from './pet'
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
    return listenWithRetry((onError) =>
      onSnapshot(
        doc(db!, 'users', uid),
        (snap) => setId((snap.data()?.householdId as string | undefined) ?? null),
        onError,
      ),
    )
  }, [uid])
  return id
}

/** undefined = 載入中；null = 找不到或無權讀取（避免永久停在 Splash）。 */
export function useHousehold(id: string | null | undefined) {
  const [state, setState] = useState<{ id: string; value: Household | null } | null>(null)
  useEffect(() => {
    if (!db || !id) return
    let failures = 0
    return listenWithRetry((onError) =>
      onSnapshot(
        doc(db!, 'households', id),
        (snap) => {
          failures = 0
          setState({ id, value: snap.exists() ? ({ id: snap.id, ...snap.data() } as Household) : null })
        },
        (e) => {
          failures += 1
          if (failures >= 3) setState({ id, value: null })
          onError(e)
        },
      ),
    )
  }, [id])
  if (!id) return undefined
  return state?.id === id ? state.value : undefined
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

/** 全家共用嘅寵物（households/{hid}/pet/state）。未有文件時當佢啱啱出世。 */
export function usePet(householdId: string | null | undefined) {
  const [pet, setPet] = useState<PetDoc | null>(null)
  useEffect(() => {
    if (!db || !householdId) return
    return listenWithRetry((onError) =>
      onSnapshot(
        petRef(householdId),
        (snap) => setPet(snap.exists() ? (snap.data() as PetDoc) : newPet(Date.now())),
        onError,
      ),
    )
  }, [householdId])
  return pet
}

const petRef = (hid: string) => doc(db!, 'households', hid, 'pet', 'state')

export async function setPetOutfit(hid: string, outfit: Outfit) {
  if (!db) return
  await runTransaction(db, async (tx) => {
    const ref = petRef(hid)
    const snap = await tx.get(ref)
    if (snap.exists()) tx.update(ref, { outfit })
    else tx.set(ref, { ...newPet(Date.now()), outfit })
  })
}

export async function setPetId(hid: string, petId: PetId) {
  if (!db) return
  await runTransaction(db, async (tx) => {
    const ref = petRef(hid)
    const snap = await tx.get(ref)
    if (snap.exists()) tx.update(ref, { petId })
    else tx.set(ref, { ...newPet(Date.now()), petId })
  })
}

export async function setPetName(hid: string, rawName: string) {
  if (!db) return
  const name = normalizePetName(rawName)
  await runTransaction(db, async (tx) => {
    const ref = petRef(hid)
    const snap = await tx.get(ref)
    if (snap.exists()) tx.update(ref, { name })
    else tx.set(ref, { ...newPet(Date.now()), name })
  })
}

export type PetCareOutcome = 'ok' | 'cooldown' | 'error'

/**
 * 原子化餵食／互動入口（runTransaction 防止雙人同時操作互相覆蓋）。
 * 支援區分成功、冷卻中與寫入失敗。
 */
export async function carePet(hid: string, source: FeedSource = 'task'): Promise<PetCareOutcome> {
  if (!db) return 'error'
  try {
    return await runTransaction(db, async (tx) => {
      const ref = petRef(hid)
      const snap = await tx.get(ref)
      const now = Date.now()
      const current = snap.exists() ? (snap.data() as PetDoc) : newPet(now)
      const next =
        source === 'snack' ? tryFeedSnack(current, now)
        : source === 'pat' ? tryPatPet(current, now)
        : feed(current, now, source)
      if (!next) return 'cooldown'
      tx.set(ref, next)
      return 'ok'
    })
  } catch (e) {
    console.warn('pet feed failed', e)
    return 'error'
  }
}

export async function feedPet(hid: string, source: FeedSource = 'task'): Promise<boolean> {
  return (await carePet(hid, source)) === 'ok'
}

export function feedSnack(hid: string): Promise<PetCareOutcome> {
  return carePet(hid, 'snack')
}

export function patPet(hid: string): Promise<PetCareOutcome> {
  return carePet(hid, 'pat')
}

/* ---------- Household ---------- */

function newInviteCode() {
  return String(Math.floor(100000 + Math.random() * 900000))
}

export async function createHousehold(user: User) {
  if (!db) throw new Error('Firebase 未設定')
  let code = ''
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = newInviteCode()
    const existing = await getDoc(doc(db, 'invites', candidate))
    if (!existing.exists()) {
      code = candidate
      break
    }
  }
  if (!code) throw new Error('邀請碼產生失敗，請再試一次。')
  const ref = doc(collection(db, 'households'))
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

/** 只有一位成員（未有伴侶加入）時，允許離開並刪除這個空家，回到 Onboarding。 */
export async function leaveEmptyHousehold(uid: string, household: Household) {
  if (!db) throw new Error('Firebase 未設定')
  if (household.members.length !== 1 || household.members[0] !== uid) {
    throw new Error('已有伴侶加入的家未能刪除。')
  }
  const batch = writeBatch(db)
  batch.delete(doc(db, 'invites', household.inviteCode))
  batch.delete(doc(db, 'households', household.id))
  batch.set(doc(db, 'users', uid), { householdId: deleteField(), joinCode: deleteField() }, { merge: true })
  await batch.commit()
}

/** 若帳號指向的家已不存在，解除綁定回到 Onboarding。 */
export async function clearHouseholdLink(uid: string) {
  if (!db) return
  await setDoc(doc(db, 'users', uid), { householdId: deleteField(), joinCode: deleteField() }, { merge: true })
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
  return addDoc(tasksCol(hid), taskDoc(uid, input))
}

export function updateTask(hid: string, id: string, input: TaskInput, uid: string, wasUrgent: boolean) {
  // Turning a job urgent makes it pop up again for the partner.
  return updateDoc(doc(tasksCol(hid), id), { ...input, ...(input.urgent && !wasUrgent ? { seenBy: [uid] } : {}) })
}

/** The urgent pop-up has been shown to this person: never show it again for this job. */
export function markUrgentSeen(hid: string, id: string, uid: string) {
  return updateDoc(doc(tasksCol(hid), id), { seenBy: arrayUnion(uid) })
}

/**
 * Tick or untick a job.
 * Ticking a repeating job also makes its next round (quietly: no 「新增」 notification);
 * unticking takes that round back if it is still open. Returns the next round's id, if any.
 */
export async function toggleTask(hid: string, task: Task, uid: string, next?: Task) {
  const done = !task.done
  const batch = writeBatch(db!)
  const update: Record<string, unknown> = {
    done,
    doneAt: done ? serverTimestamp() : null,
    doneBy: done ? uid : null,
  }
  if (done) {
    // Separate write: a pet problem must never stop the task from ticking.
    void feedPet(hid, 'task')
    if (task.repeat) {
      const ref = doc(tasksCol(hid))
      batch.set(ref, {
        title: task.title,
        note: task.note,
        assignee: task.assignee,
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
