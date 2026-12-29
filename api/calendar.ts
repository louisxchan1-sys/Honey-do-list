import { randomBytes } from 'node:crypto'
import { adminAuth, adminDb } from './_lib/admin.js'
import { Reauth, accessToken, authUrl, linkRef, listCalendars, personEvents, revoke, stateRef, type GoogleLink } from './_lib/google.js'

const ISO = /^\d{4}-\d{2}-\d{2}$/
const STATE_MS = 10 * 60_000

async function caller(request: Request) {
  const idToken = request.headers.get('authorization')?.replace(/^Bearer /, '')
  if (!idToken) return null
  return adminAuth().verifyIdToken(idToken).then((t) => t.uid, () => null)
}

const bad = (error: string, status = 400) => Response.json({ error }, { status })

/**
 * GET /api/calendar?hid=&from=&to=   → { me, partner }: each person's Google 日曆 events (HK time).
 * GET /api/calendar?settings=1       → my connection: { status, email, calendars[] }.
 * Both need  Authorization: Bearer <Firebase ID token>.
 */
export async function GET(request: Request) {
  const uid = await caller(request)
  if (!uid) return bad('unauthorized', 401)
  const q = new URL(request.url).searchParams

  if (q.get('settings')) {
    const link = (await linkRef(uid).get()).data() as GoogleLink | undefined
    if (!link) return Response.json({ status: 'none' })
    try {
      const all = await listCalendars(await accessToken(link.refreshToken))
      const picked = (c: { id: string; primary: boolean }) => link.calendars.includes(c.id) || (c.primary && link.calendars.includes('primary'))
      return Response.json({ status: 'ok', email: link.email, calendars: all.map((c) => ({ ...c, selected: picked(c) })) })
    } catch (e) {
      if (e instanceof Reauth) return Response.json({ status: 'reauth', email: link.email })
      throw e
    }
  }

  const hid = q.get('hid') ?? '', from = q.get('from') ?? '', to = q.get('to') ?? ''
  if (!hid || !ISO.test(from) || !ISO.test(to) || from > to) return bad('bad range')
  if (Date.parse(to) - Date.parse(from) > 62 * 86400000) return bad('range too long')
  const members = ((await adminDb().doc(`households/${hid}`).get()).data()?.members as string[] | undefined) ?? []
  if (!members.includes(uid)) return bad('not a member', 403)
  const partner = members.find((m) => m !== uid)
  const [me, them] = await Promise.all([
    personEvents(uid, from, to, true),
    partner ? personEvents(partner, from, to, false) : { status: 'none' as const, events: [] },
  ])
  return Response.json({ me, partner: them })
}

/**
 * POST /api/calendar  { action }  with the Firebase ID token.
 *  connect            → { url } to send the browser to Google.
 *  finish {code}      → binds the Google consent that came back to this account (see api/google-callback.ts).
 *  select {calendars} → which of my calendars to show.
 *  disconnect         → revoke at Google and forget the token.
 */
export async function POST(request: Request) {
  const uid = await caller(request)
  if (!uid) return bad('unauthorized', 401)
  const body = (await request.json().catch(() => ({}))) as { action?: string; code?: string; calendars?: unknown }

  if (body.action === 'connect') {
    const state = randomBytes(24).toString('base64url')
    await stateRef(state).set({ uid, exp: Date.now() + STATE_MS })
    return Response.json({ url: authUrl(request, state) })
  }

  if (body.action === 'finish') {
    // code = "<state>.<claim>": the claim only ever reached the browser that did the consent,
    // and the state belongs to whoever pressed 連接 — both must match, so nobody can attach someone else's calendar.
    const [state, claim] = String(body.code ?? '').split('.')
    if (!state || !claim) return bad('bad code')
    const ref = stateRef(state)
    const s = (await ref.get()).data() as { uid: string; exp: number; claim?: string; refreshToken?: string; email?: string } | undefined
    if (!s || s.uid !== uid || s.claim !== claim || !s.refreshToken || s.exp < Date.now()) return bad('expired', 410)
    const old = (await linkRef(uid).get()).data() as GoogleLink | undefined
    const sameAccount = old && old.email && s.email && old.email === s.email
    const calendars = sameAccount && old.calendars?.length ? old.calendars : ['primary']
    await linkRef(uid).set({ refreshToken: s.refreshToken, email: s.email ?? '', calendars } satisfies GoogleLink)
    await ref.delete()
    if (old && old.refreshToken !== s.refreshToken) await revoke(old.refreshToken)
    return Response.json({ ok: true })
  }

  if (body.action === 'select') {
    const ids = body.calendars
    if (!Array.isArray(ids) || ids.length > 50 || !ids.every((x) => typeof x === 'string')) return bad('bad calendars')
    const link = (await linkRef(uid).get()).data() as GoogleLink | undefined
    if (!link) return bad('not connected', 409)
    const own = new Set((await listCalendars(await accessToken(link.refreshToken))).map((c) => c.id))
    await linkRef(uid).update({ calendars: ids.filter((id) => own.has(id)) })
    return Response.json({ ok: true })
  }

  if (body.action === 'disconnect') {
    const link = (await linkRef(uid).get()).data() as GoogleLink | undefined
    if (link) await revoke(link.refreshToken)
    await linkRef(uid).delete()
    return Response.json({ ok: true })
  }

  return bad('bad action')
}
