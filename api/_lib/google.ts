import { adminDb } from './admin.js'
import type { CalEvent, PersonCal } from '../../src/lib/calendar.js'

// GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET: a "Web application" OAuth client in Google Cloud,
// with https://<your-domain>/api/google-callback as an authorised redirect URI.
const TZ = 'Asia/Hong_Kong'
export const SCOPE = 'https://www.googleapis.com/auth/calendar.readonly'

/** Server-only doc (no Firestore rule lets a client read it): googleCalendar/{uid}. */
export interface GoogleLink { refreshToken: string; email: string; calendars: string[] }
export const linkRef = (uid: string) => adminDb().doc(`googleCalendar/${uid}`)
/** One connect attempt (server-only, 10 minutes): googleOAuth/{state} = { uid, exp, claim?, refreshToken?, email? }. */
export const stateRef = (state: string) => adminDb().doc(`googleOAuth/${state}`)

function client() {
  const id = process.env.GOOGLE_CLIENT_ID, secret = process.env.GOOGLE_CLIENT_SECRET
  if (!id || !secret) throw new Error('GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET not set')
  return { id, secret }
}

export const redirectUri = (request: Request) => `${new URL(request.url).origin}/api/google-callback`

export function authUrl(request: Request, state: string) {
  const q = new URLSearchParams({
    client_id: client().id, redirect_uri: redirectUri(request), response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state,
  })
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`
}

const FETCH_TIMEOUT_MS = 10_000

async function token(params: Record<string, string>) {
  const { id, secret } = client()
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: id, client_secret: secret, ...params }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  })
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; scope?: string; error?: string }
  return { ok: res.ok, ...body }
}

export const exchangeCode = (request: Request, code: string) =>
  token({ grant_type: 'authorization_code', code, redirect_uri: redirectUri(request) })

/** Thrown when Google no longer accepts the refresh token (revoked, expired, password changed). */
export class Reauth extends Error {}

export async function accessToken(refreshToken: string) {
  const t = await token({ grant_type: 'refresh_token', refresh_token: refreshToken })
  if (t.error === 'invalid_grant') throw new Reauth()
  if (!t.access_token) throw new Error(`token refresh failed: ${t.error}`)
  return t.access_token
}

export async function gapi<T>(access: string, path: string, query: Record<string, string> = {}): Promise<T> {
  const res = await fetch(`https://www.googleapis.com/calendar/v3/${path}?${new URLSearchParams(query)}`, {
    headers: { authorization: `Bearer ${access}` },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  })
  if (res.status === 401) throw new Reauth()
  if (!res.ok) throw new Error(`Google Calendar ${res.status}: ${await res.text()}`)
  return res.json() as Promise<T>
}

export async function revoke(refreshToken: string) {
  await fetch('https://oauth2.googleapis.com/revoke', {
    method: 'POST',
    body: new URLSearchParams({ token: refreshToken }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  }).catch(() => {})
}

interface GCalendar { id: string; summary: string; primary?: boolean; summaryOverride?: string }
export async function listCalendars(access: string) {
  const r = await gapi<{ items?: GCalendar[] }>(access, 'users/me/calendarList', { minAccessRole: 'reader' })
  return (r.items ?? []).map((c) => ({ id: c.id, name: c.summaryOverride || c.summary, primary: !!c.primary }))
}

/** '2026-12-13T09:30:00+08:00' -> '2026-12-13T09:30' in Hong Kong time. */
export function toHK(dateTime: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(dateTime)).map((x) => [x.type, x.value]),
  )
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}

interface GEvent {
  id: string; status?: string; summary?: string; location?: string; htmlLink?: string; visibility?: string
  start: { date?: string; dateTime?: string }; end: { date?: string; dateTime?: string }
  attendees?: { self?: boolean; responseStatus?: string }[]
}

/** One person's events between two HK dates (`to` inclusive), from every calendar they ticked. */
export async function personEvents(uid: string, from: string, to: string, viewerIsOwner: boolean): Promise<PersonCal> {
  const link = (await linkRef(uid).get()).data() as GoogleLink | undefined
  if (!link) return { status: 'none', events: [] }
  try {
    const access = await accessToken(link.refreshToken)
    const timeMin = new Date(`${from}T00:00:00+08:00`).toISOString()
    const timeMax = new Date(new Date(`${to}T00:00:00+08:00`).getTime() + 86400000).toISOString()
    const lists = await Promise.all(link.calendars.map((cal) =>
      // shortcut: first 250 events per calendar per range, no paging; plenty for a 6-week month view.
      gapi<{ items?: GEvent[] }>(access, `calendars/${encodeURIComponent(cal)}/events`, {
        timeMin, timeMax, singleEvents: 'true', orderBy: 'startTime', maxResults: '250', timeZone: TZ,
      }).catch((e) => { if (e instanceof Reauth) throw e; console.warn('calendar skipped', cal, e); return { items: [] } }),
    ))
    const seen = new Set<string>()
    const events: CalEvent[] = []
    for (const g of lists.flatMap((l) => l.items ?? [])) {
      if (g.status === 'cancelled' || seen.has(g.id)) continue
      if (g.attendees?.some((a) => a.self && a.responseStatus === 'declined')) continue
      seen.add(g.id)
      const allDay = !!g.start.date
      const hidden = !viewerIsOwner && (g.visibility === 'private' || g.visibility === 'confidential')
      events.push({
        id: g.id,
        title: hidden ? '忙碌' : g.summary || '（無標題）',
        allDay,
        start: allDay ? g.start.date! : toHK(g.start.dateTime!),
        end: allDay ? g.end.date! : toHK(g.end.dateTime!),
        ...(hidden ? { busy: true } : { location: g.location, link: viewerIsOwner ? g.htmlLink : undefined }),
      })
    }
    return { status: 'ok', events }
  } catch (e) {
    if (e instanceof Reauth) return { status: 'reauth', events: [] }
    console.error('calendar read failed', uid, e)
    return { status: 'error', events: [] }
  }
}
