import { adminAuth, adminDb, dueLabel, pushToUser, type PushMessage } from './_lib/admin.js'

type Kind = 'created' | 'assigned' | 'completed' | 'test'

/**
 * POST /api/notify  { householdId, taskId, kind }  with  Authorization: Bearer <Firebase ID token>
 * The app calls this after a write; the server reads the task itself and decides
 * whether the partner should hear about it, so the client cannot send arbitrary text.
 */
export async function POST(request: Request) {
  const idToken = request.headers.get('authorization')?.replace(/^Bearer /, '')
  if (!idToken) return Response.json({ error: 'no token' }, { status: 401 })
  let uid: string
  try {
    uid = (await adminAuth().verifyIdToken(idToken)).uid
  } catch {
    return Response.json({ error: 'bad token' }, { status: 401 })
  }

  const { householdId, taskId, kind } = (await request.json().catch(() => ({}))) as {
    householdId?: string
    taskId?: string
    kind?: Kind
  }

  if (kind === 'test') {
    const sent = await pushToUser(uid, { title: 'Honey-do 通知已開啟 🔔', body: '之後有新家務或對方完成，會喺度通知你。', tag: 'test' })
    return Response.json({ sent })
  }
  if (!householdId || !taskId || (kind !== 'created' && kind !== 'assigned' && kind !== 'completed')) {
    return Response.json({ error: 'bad request' }, { status: 400 })
  }

  const db = adminDb()
  const household = (await db.doc(`households/${householdId}`).get()).data()
  const members = (household?.members as string[] | undefined) ?? []
  if (!members.includes(uid)) return Response.json({ error: 'not a member' }, { status: 403 })
  const partner = members.find((m) => m !== uid)
  if (!partner) return Response.json({ sent: 0 })

  const task = (await db.doc(`households/${householdId}/tasks/${taskId}`).get()).data()
  if (!task) return Response.json({ sent: 0 })
  const actor = (household?.memberNames?.[uid] as string | undefined) ?? '伴侶'

  const msg = buildMessage(kind, taskId, task, uid, partner, actor)
  if (!msg) return Response.json({ sent: 0 })
  return Response.json({ sent: await pushToUser(partner, msg) })
}

/** Decide what (if anything) the partner should hear about this task. */
export function buildMessage(
  kind: 'created' | 'assigned' | 'completed',
  taskId: string,
  task: Record<string, any>,
  uid: string,
  partner: string,
  actor: string,
): PushMessage | null {
  let msg: PushMessage | null = null
  const label = task.dueDate ? dueLabel(task.dueDate) : ''
  const due = !label ? '' : label === '已過期' ? '・已過期' : `・${label}到期`
  if (kind === 'created' && !task.done && task.createdBy === uid) {
    // Every new task is news to the partner, whoever it is for.
    const who = task.assignee === partner ? '交咗俾你' : task.assignee === 'both' ? '新增咗一齊做嘅事' : '新增咗自己要做嘅事'
    msg = { title: `📋 ${task.title}`, body: `${actor} ${who}${due}`, tag: `task-${taskId}` }
  } else if (kind === 'assigned' && !task.done && (task.assignee === partner || task.assignee === 'both')) {
    msg = {
      title: `📋 ${task.title}`,
      body: task.assignee === 'both' ? `${actor} 改咗做一齊做${due}` : `${actor} 交咗俾你${due}`,
      tag: `task-${taskId}`,
    }
  } else if (kind === 'completed' && task.done && task.doneBy === uid) {
    msg = { title: `✅ ${actor} 完成咗`, body: task.title, tag: `task-${taskId}` }
  }
  if (msg && task.urgent && kind !== 'completed') msg = { ...msg, title: `🚨 緊急任務：${task.title}！！！！！` }
  return msg
}
