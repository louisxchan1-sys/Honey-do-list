import { adminDb, hkToday, pushToUser } from './_lib/admin.js'

/**
 * GET /api/daily — Vercel Cron, every morning (see vercel.json; 00:00 UTC = 08:00 Hong Kong).
 * Each person gets one summary of jobs that are theirs (or shared) and due today or overdue.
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
      const mine = open.filter((t) => t.assignee === uid || t.assignee === 'both')
      if (!mine.length) continue
      const overdue = mine.filter((t) => t.dueDate < today).length
      const dueToday = mine.length - overdue
      const parts = [dueToday && `今日到期 ${dueToday} 項`, overdue && `已過期 ${overdue} 項`].filter(Boolean)
      const names = mine.slice(0, 3).map((t) => t.title).join('、') + (mine.length > 3 ? '…' : '')
      sent += await pushToUser(uid, { title: `☀️ ${parts.join('，')}`, body: names, tag: 'daily' })
    }
  }
  return Response.json({ sent })
}
