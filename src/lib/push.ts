import { getApp } from 'firebase/app'
import { deleteToken, getMessaging, getToken, isSupported } from 'firebase/messaging'
import { arrayRemove, arrayUnion, doc, getDoc, setDoc } from 'firebase/firestore'
import { auth, db, isConfigured } from './firebase'

const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined
const TOKEN_KEY = 'honeydo.fcmToken'

export type PushState =
  | 'unsupported' // browser cannot do Web Push at all
  | 'needs-home-screen' // iPhone/iPad in Safari: add to home screen first
  | 'not-configured' // VAPID key missing from the build
  | 'denied' // the person blocked notifications
  | 'off'
  | 'on'

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

export async function getPushState(): Promise<PushState> {
  if (isIOS() && !isStandalone()) return 'needs-home-screen'
  if (!isConfigured || !('serviceWorker' in navigator) || !('Notification' in window) || !(await isSupported())) {
    return 'unsupported'
  }
  if (!VAPID_KEY) return 'not-configured'
  if (Notification.permission === 'denied') return 'denied'
  return Notification.permission === 'granted' && localStorage.getItem(TOKEN_KEY) ? 'on' : 'off'
}

/** Must run from a tap: iOS only shows the permission prompt for a user gesture. */
export async function enablePush(uid: string): Promise<PushState> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off'
  const registration = await navigator.serviceWorker.ready
  const token = await getToken(getMessaging(getApp()), { vapidKey: VAPID_KEY, serviceWorkerRegistration: registration })
  await setDoc(doc(db!, 'users', uid), { fcmTokens: arrayUnion(token) }, { merge: true })
  localStorage.setItem(TOKEN_KEY, token)
  return 'on'
}

export async function disablePush(uid: string): Promise<PushState> {
  const token = localStorage.getItem(TOKEN_KEY)
  if (token) {
    await setDoc(doc(db!, 'users', uid), { fcmTokens: arrayRemove(token) }, { merge: true })
    await deleteToken(getMessaging(getApp())).catch(() => {})
    localStorage.removeItem(TOKEN_KEY)
  }
  return 'off'
}

/** Tokens rotate; on each launch make sure this device's current token is on file. */
export async function refreshPushToken(uid: string) {
  if ((await getPushState()) !== 'on') return
  const registration = await navigator.serviceWorker.ready
  const token = await getToken(getMessaging(getApp()), { vapidKey: VAPID_KEY, serviceWorkerRegistration: registration })
  const old = localStorage.getItem(TOKEN_KEY)
  if (token === old) {
    const saved = (await getDoc(doc(db!, 'users', uid))).data()?.fcmTokens as string[] | undefined
    if (saved?.includes(token)) return
  }
  await setDoc(doc(db!, 'users', uid), { fcmTokens: arrayUnion(token) }, { merge: true })
  if (old && old !== token) await setDoc(doc(db!, 'users', uid), { fcmTokens: arrayRemove(old) }, { merge: true })
  localStorage.setItem(TOKEN_KEY, token)
}

/** Ask the server to tell the partner. Best effort: a failed notification never blocks the app. */
export function notifyPartner(householdId: string, taskId: string, kind: 'created' | 'assigned' | 'completed') {
  return callNotify({ householdId, taskId, kind })
}

/** Tell the partner about a new chat message (skipped by the server while they are in the chat). */
export function notifyChat(householdId: string, messageId: string) {
  return callNotify({ householdId, messageId, kind: 'chat' })
}

/** A push to this person's own devices, right after turning notifications on. */
export const sendTestPush = () => callNotify({ kind: 'test' })

async function callNotify(payload: Record<string, string>) {
  try {
    const idToken = await auth?.currentUser?.getIdToken()
    if (!idToken) return
    await fetch('/api/notify', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${idToken}` },
      body: JSON.stringify(payload),
    })
  } catch (e) {
    console.warn('notify failed', e)
  }
}
