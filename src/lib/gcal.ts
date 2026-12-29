import { useEffect, useState } from 'react'
import { auth } from './firebase'
import type { PersonCal, Who } from './calendar'

/** Calls /api/calendar as the signed-in person. Throws on a non-2xx answer. */
async function api<T>(method: 'GET' | 'POST', query: string, body?: object): Promise<T> {
  const idToken = await auth?.currentUser?.getIdToken()
  const res = await fetch(`/api/calendar${query}`, {
    method,
    headers: { authorization: `Bearer ${idToken}`, ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`calendar ${res.status}`)
  return res.json() as Promise<T>
}

/** Send this window to Google's consent screen; it comes back to /?page=calendar&gcal=… */
export async function connectGoogle() {
  const { url } = await api<{ url: string }>('POST', '', { action: 'connect' })
  location.href = url
}
export const finishGoogle = (code: string) => api('POST', '', { action: 'finish', code })
export const disconnectGoogle = () => api('POST', '', { action: 'disconnect' })
export const selectCalendars = (calendars: string[]) => api('POST', '', { action: 'select', calendars })

export interface GoogleSettings {
  status: 'none' | 'ok' | 'reauth'
  email?: string
  calendars?: { id: string; name: string; primary: boolean; selected: boolean }[]
}
export const getGoogleSettings = () => api<GoogleSettings>('GET', '?settings=1')

export type People = Record<Who, PersonCal>
const EMPTY_OK: People = { me: { status: 'ok', events: [] }, partner: { status: 'ok', events: [] } }
const EMPTY_ERR: People = { me: { status: 'error', events: [] }, partner: { status: 'error', events: [] } }

interface FetchResult {
  reqId: string
  people: People | null
  failed: boolean
}

/**
 * Both people's events for [from, to]. Shows cached copy straight away;
 * accurately separates offline cached display vs online API failure.
 */
export function useCalendar(hid: string, from: string, to: string, version: number) {
  const key = cacheKey(hid, from)
  const reqId = `${key}:${to}:${version}`
  const [result, setResult] = useState<FetchResult | null>(null)

  useEffect(() => {
    let live = true
    api<People>('GET', `?hid=${encodeURIComponent(hid)}&from=${from}&to=${to}`)
      .then((people) => {
        try { localStorage.setItem(key, JSON.stringify(people)) } catch { /* ignore */ }
        if (live) setResult({ reqId, people, failed: false })
      })
      .catch((e) => {
        console.warn('calendar load failed', e)
        if (live) setResult({ reqId, people: null, failed: true })
      })
    return () => { live = false }
  }, [hid, from, to, key, reqId])

  const cachedCopy = cached(key)
  const settled = result?.reqId === reqId
  const loading = !settled
  const failed = settled && result.failed
  const people = settled && result.people ? result.people : cachedCopy ?? (failed ? EMPTY_ERR : EMPTY_OK)
  const stale = Boolean(cachedCopy && (!settled || failed))
  return { people, stale, loading, failed, hasCache: Boolean(cachedCopy) }
}

const cacheKey = (hid: string, from: string) => `honeydo.cal.${hid}.${from}`
export const cachedPeople = (hid: string, from: string) => cached(cacheKey(hid, from))

function cached(key: string): People | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as People) : null
  } catch {
    return null
  }
}
