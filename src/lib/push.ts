import { getApp } from 'firebase/app'
import { deleteToken, getMessaging, getToken, isSupported } from 'firebase/messaging'
import { arrayRemove, arrayUnion, doc, getDoc, setDoc } from 'firebase/firestore'
import { auth, db, isConfigured } from './firebase'
import { debounceBatch } from './shopping'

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

/** A push-setup step that failed or hung; `step` says which one, for the on-screen message. */
export class PushSetupError extends Error {
  step: 'permission' | 'service-worker' | 'subscribe' | 'save'
  timedOut: boolean
  constructor(step: PushSetupError['step'], timedOut: boolean, cause?: unknown) {
    super(`${step}${timedOut ? ' timed out' : ' failed'}`, { cause })
    this.step = step
    this.timedOut = timedOut
  }
}

function step<T>(name: PushSetupError['step'], p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new PushSetupError(name, true)), ms)
    p.then(
      (v) => { clearTimeout(timer); resolve(v) },
      (e) => { clearTimeout(timer); reject(e instanceof PushSetupError ? e : new PushSetupError(name, false, e)) },
    )
  })
}

/** The app's service worker; registers it again if the page somehow has none. */
async function swRegistration() {
  const existing = await navigator.serviceWorker.getRegistration('/')
  if (!existing) await navigator.serviceWorker.register('/sw.js', { scope: '/', type: 'classic' })
  return navigator.serviceWorker.ready
}

/** Must run from a tap: iOS only shows the permission prompt for a user gesture. Never hangs. */
export async function enablePush(uid: string): Promise<PushState> {
  const permission = await step('permission', Notification.requestPermission(), 60_000)
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off'
  const registration = await step('service-worker', swRegistration(), 10_000)
  const token = await step(
    'subscribe',
    getToken(getMessaging(getApp()), { vapidKey: VAPID_KEY, serviceWorkerRegistration: registration }),
    20_000,
  )
  localStorage.setItem(TOKEN_KEY, token)
  // The local cache takes the write at once; only the server acknowledgement can lag, so don't block on it.
  const save = setDoc(doc(db!, 'users', uid), { fcmTokens: arrayUnion(token) }, { merge: true })
  await step('save', save, 10_000).catch((e) => console.warn('token save pending', e))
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
  const registration = await swRegistration()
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

/** Tell the partner about a game invite or acceptance. */
export function notifyGame(householdId: string, matchId: string, event: 'invite' | 'accepted') {
  return callNotify({ householdId, matchId, event, kind: 'game' })
}

const SHOP_NOTIFY_WAIT = 60_000
const shopBatchers = new Map<string, ReturnType<typeof debounceBatch<string>>>()
let shopUnloadBound = false

function flushAllShopping() {
  for (const batcher of shopBatchers.values()) batcher.flushNow()
}

function bindShopFlush() {
  if (shopUnloadBound || typeof window === 'undefined') return
  shopUnloadBound = true
  window.addEventListener('pagehide', flushAllShopping)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAllShopping()
  })
}

/**
 * 購物清單新增項目：1 分鐘內未再新增則合併通知一次；切換背景或關閉頁面時以 keepalive 立即送出。
 */
export function notifyShopping(householdId: string, itemId: string) {
  bindShopFlush()
  let add = shopBatchers.get(householdId)
  if (!add) {
    add = debounceBatch<string>(SHOP_NOTIFY_WAIT, (itemIds) => callNotify({ householdId, itemIds, kind: 'shopping' }, true))
    shopBatchers.set(householdId, add)
  }
  add(itemId)
}

/** A push to this person's own devices, right after turning notifications on. */
export const sendTestPush = () => callNotify({ kind: 'test' })

async function callNotify(payload: Record<string, string | string[]>, keepalive = false) {
  try {
    const idToken = await auth?.currentUser?.getIdToken()
    if (!idToken) return
    await fetch('/api/notify', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${idToken}` },
      body: JSON.stringify(payload),
      keepalive,
    })
  } catch (e) {
    console.warn('notify failed', e)
  }
}
