import { FieldValue } from 'firebase-admin/firestore'
import { adminDb, hkToday } from './_lib/admin.js'

// Mirrors src/lib/points.ts: 小 10／中 20／大 40, missing size counts as 中.
const SIZE_POINTS: Record<string, number> = { s: 10, m: 20, l: 40 }
// Jobs due before points went live are not penalised (no back-dating).
const POINTS_START = '2026-12-08'

/**
 * GET /api/overdue — Vercel Cron, just after midnight Hong Kong time (see vercel.json).
 * Every open job whose due date has passed costs whoever it was assigned to its base points
 * (each member half for 「一齊」 jobs). Fixed ledger ids make it run once per job:
 * moving the due date later neither refunds nor charges again.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('unauthorized', { status: 401 })
  }
  const today = hkToday()
  const db = adminDb()
  let charged = 0

  for (const h of (await db.collection('households').get()).docs) {
    const members = (h.data().members as string[] | undefined) ?? []
    const open = await h.ref.collection('tasks').where('done', '==', false).get()
    for (const t of open.docs) {
      const task = t.data()
      if (typeof task.dueDate !== 'string' || task.dueDate >= today || task.dueDate < POINTS_START) continue
      const base = SIZE_POINTS[task.size as string] ?? SIZE_POINTS.m
      const shares =
        task.assignee === 'both' ? members.map((uid) => ({ uid, amount: -base / members.length }))
        : members.includes(task.assignee) ? [{ uid: task.assignee as string, amount: -base }]
        : []
      for (const s of shares) {
        try {
          await h.ref.collection('points').doc(`late_${t.id}_${s.uid}`).create({
            uid: s.uid,
            amount: s.amount,
            kind: 'late',
            taskId: t.id,
            title: task.title ?? '',
            at: FieldValue.serverTimestamp(),
          })
          charged++
        } catch (e) {
          if ((e as { code?: number }).code !== 6) throw e // 6 = ALREADY_EXISTS: charged before
        }
      }
    }
  }
  return Response.json({ charged })
}
