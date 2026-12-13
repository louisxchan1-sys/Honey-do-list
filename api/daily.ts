import { adminDb, hkToday, pushToUser } from './_lib/admin.js'
import { personEvents } from './_lib/google.js'
import { byTime, onDate, timeLabel } from '../src/lib/calendar.js'

/**
 * GET /api/daily — Vercel Cron, every morning (see vercel.json; 00:00 UTC = 08:00 Hong Kong).
 * Each person gets their own 今日總結 as bullet points: their Google 日曆 events today, then jobs
 * that are theirs (or shared) and due today or overdue. Nothing today → no push.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('unauthorized', { status: 401 })
  }
  const today = hkToday()
  const db = adminDb()
  let sent = 0

  for (const h of (await db.collection('households').get()).docs) {
    const members = (h.data().members as string[] | undefined) ?? []
    const open = (await h.ref.collection('tasks').where('done', '==', false).get()).docs
      .map((d) => d.data())
      .filter((t) => typeof t.dueDate === 'string' && t.dueDate <= today)

    for (const uid of members) {
      const events = (await personEvents(uid, today, today, true)).events.filter((e) => onDate(e, today)).sort(byTime(today))
      const mine = open.filter((t) => t.assignee === uid || t.assignee === 'both')
      if (!events.length && !mine.length) continue
      const lines = [
        ...events.map((e) => `• ${timeLabel(e, today)} ${e.title}`),
        ...mine.map((t) => `• ☐ ${t.title}${t.dueDate < today ? '（過期）' : ''}${t.assignee === 'both' ? '（一齊）' : ''}`),
      ]
      const parts = [events.length && `${events.length} 個日程`, mine.length && `${mine.length} 項任務`].filter(Boolean)
      sent += await pushToUser(uid, { title: `☀️ 今日 ${parts.join('、')}`, body: lines.join('\n'), tag: 'daily', url: '/?page=calendar' })
    }
  }
  return Response.json({ sent })
}
