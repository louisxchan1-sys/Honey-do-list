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
const EMPTY: People = { me: { status: 'ok', events: [] }, partner: { status: 'ok', events: [] } }

/**
 * Both people's events for [from, to]. Shows this browser's last copy straight away and while offline;
 * bump `version` to refetch. `stale` is true when what is shown did not come from the network.
 */
export function useCalendar(hid: string, from: string, to: string, version: number) {
  const key = cacheKey(hid, from)
  const [data, setData] = useState<{ people: People; stale: boolean; loading: boolean }>(() => ({ people: cached(key) ?? EMPTY, stale: true, loading: true }))

  useEffect(() => {
    let live = true // a slower answer for a month we already left must not overwrite the new one
    setData({ people: cached(key) ?? EMPTY, stale: true, loading: true })
    api<People>('GET', `?hid=${encodeURIComponent(hid)}&from=${from}&to=${to}`)
      .then((people) => {
        try { localStorage.setItem(key, JSON.stringify(people)) } catch { /* storage full or blocked: just no offline copy */ }
        if (live) setData({ people, stale: false, loading: false })
      })
      .catch((e) => {
        console.warn('calendar load failed', e)
        if (live) setData((d) => ({ ...d, loading: false }))
      })
    return () => { live = false }
  }, [hid, from, to, key, version])
  return data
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
