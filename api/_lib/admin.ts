import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { getMessaging } from 'firebase-admin/messaging'

// FIREBASE_SERVICE_ACCOUNT: the whole service-account JSON file, pasted as one Vercel env var.
function app() {
  if (getApps().length) return getApps()[0]
  // Local tests against the Firebase emulators need no credentials.
  if (process.env.FIRESTORE_EMULATOR_HOST) return initializeApp({ projectId: process.env.GCLOUD_PROJECT })
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT is not set')
  return initializeApp({ credential: cert(JSON.parse(raw)) })
}

export const adminAuth = () => getAuth(app())
export const adminDb = () => getFirestore(app())

export interface PushMessage {
  title: string
  body: string
  tag?: string
  /** Where tapping the notification goes, e.g. '/?page=chat'. */
  url?: string
}

/** Send to every device a person has turned notifications on for; prune dead tokens. */
export async function pushToUser(uid: string, msg: PushMessage) {
  const userRef = adminDb().doc(`users/${uid}`)
  const tokens = ((await userRef.get()).data()?.fcmTokens as string[] | undefined) ?? []
  if (!tokens.length) return 0
  const res = await getMessaging(app()).sendEachForMulticast({
    tokens,
    // Data-only: our service worker (src/sw.ts) shows the notification itself.
    data: { title: msg.title, body: msg.body, tag: msg.tag ?? '', url: msg.url ?? '/' },
    webpush: { headers: { Urgency: 'high', TTL: String(60 * 60 * 24) } },
  })
  const dead = res.responses
    .map((r, i) => (r.error && /registration-token-not-registered|invalid-registration-token|invalid-argument/.test(r.error.code) ? tokens[i] : null))
    .filter((t): t is string => !!t)
  if (dead.length) await userRef.update({ fcmTokens: FieldValue.arrayRemove(...dead) })
  return res.successCount
}

/** Today's date in Hong Kong as YYYY-MM-DD. */
export function hkToday(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Hong_Kong' }).format(d)
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

export function dueLabel(iso: string) {
  if (iso === hkToday()) return '今日'
  if (iso === hkToday(1)) return '明日'
  if (iso < hkToday()) return '已過期'
  const [y, m, d] = iso.split('-').map(Number)
  return `${m}月${d}日（${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}）`
}
