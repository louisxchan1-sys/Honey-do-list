import { randomBytes } from 'node:crypto'
import { SCOPE, exchangeCode, listCalendars, stateRef } from './_lib/google.js'

const back = (request: Request, gcal: string) => Response.redirect(`${new URL(request.url).origin}/?page=calendar&gcal=${gcal}`, 302)

/**
 * GET /api/google-callback?code=&state=  — Google sends the browser here after consent.
 * We park the refresh token on the state doc with a one-off claim, and send the browser back to the app,
 * which calls POST /api/calendar {action:'finish'} while signed in. (On iPhone this page may open in
 * Safari instead of the home-screen app; the claim still works once the person is signed in there.)
 */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams
  const state = q.get('state') ?? '', code = q.get('code')
  if (!state || !code) return back(request, 'error')
  const ref = stateRef(state)
  const s = (await ref.get()).data() as { exp: number; claim?: string } | undefined
  if (!s || s.claim || s.exp < Date.now()) return back(request, 'error')

  const t = await exchangeCode(request, code)
  if (!t.refresh_token) return back(request, 'error')
  // Google's consent screen lets people untick the calendar box.
  if (!t.scope?.split(' ').includes(SCOPE)) return back(request, 'noscope')
  const primary = (await listCalendars(t.access_token!).catch(() => [])).find((c) => c.primary)

  const claim = randomBytes(18).toString('base64url')
  await ref.update({ claim, refreshToken: t.refresh_token, email: primary?.id ?? '' })
  return back(request, `${state}.${claim}`)
}
