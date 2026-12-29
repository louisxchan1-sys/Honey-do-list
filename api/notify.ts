import { adminAuth, adminDb, dueLabel, pushToUser, type PushMessage } from './_lib/admin.js'

type Kind = 'created' | 'assigned' | 'completed' | 'chat' | 'shopping' | 'game' | 'test'

/** The partner counts as 「喺聊天室」 if their app said so within this long. */
const ACTIVE_MS = 45_000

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

  const { householdId, taskId, messageId, matchId, event, itemIds, kind } = (await request.json().catch(() => ({}))) as {
    householdId?: string
    taskId?: string
    messageId?: string
    matchId?: string
    event?: 'invite' | 'accepted'
    itemIds?: unknown
    kind?: Kind
  }

  if (kind === 'test') {
    const sent = await pushToUser(uid, { title: 'Honey-do 通知已開啟 🔔', body: '之後有新任務、聊天訊息或小遊戲邀請，都會在此通知你。', tag: 'test', url: '/?page=tasks' })
    return Response.json({ sent })
  }
  if (kind === 'chat') return notifyChat(uid, householdId, messageId)
  if (kind === 'shopping') return notifyShopping(uid, householdId, itemIds)
  if (kind === 'game') return notifyGame(uid, householdId, matchId, event)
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

/** 聊天室：新訊息推俾對方；對方正喺聊天室就唔推。同一個家嘅訊息共用一個 tag，新嘅取代舊嘅。 */
async function notifyChat(uid: string, householdId?: string, messageId?: string) {
  if (!householdId || !messageId) return Response.json({ error: 'bad request' }, { status: 400 })
  const db = adminDb()
  const household = (await db.doc(`households/${householdId}`).get()).data()
  const members = (household?.members as string[] | undefined) ?? []
  if (!members.includes(uid)) return Response.json({ error: 'not a member' }, { status: 403 })
  const partner = members.find((m) => m !== uid)
  if (!partner) return Response.json({ sent: 0 })

  const msg = (await db.doc(`households/${householdId}/messages/${messageId}`).get()).data()
  if (!msg || msg.from !== uid || msg.unsent) return Response.json({ sent: 0 })

  const read = (await db.doc(`households/${householdId}/chatRead/${partner}`).get()).data()
  const activeAt = read?.activeAt?.toMillis?.() as number | undefined
  if (activeAt && Date.now() - activeAt < ACTIVE_MS) return Response.json({ sent: 0, active: true })

  const actor = (household?.memberNames?.[uid] as string | undefined) ?? '伴侶'
  let body = String(msg.text ?? '')
  if (msg.taskId) {
    const task = (await db.doc(`households/${householdId}/tasks/${msg.taskId}`).get()).data()
    const quote = task ? `📋 ${task.title}` : '📋 任務'
    body = body ? `${quote}｜${body}` : quote
  } else if (msg.matchId && !body) {
    body = '🎮 傳送了一張小遊戲對局卡'
  }
  if (body.length > 140) body = body.slice(0, 139) + '…'
  const sent = await pushToUser(partner, { title: `💬 ${actor}`, body, tag: `chat-${householdId}`, url: '/?page=chat' })
  return Response.json({ sent })
}

/** 小遊戲邀請或開局通知，避免即時對戰因未收到通知而逾時。 */
async function notifyGame(uid: string, householdId?: string, matchId?: string, event?: 'invite' | 'accepted') {
  if (!householdId || !matchId || (event !== 'invite' && event !== 'accepted')) {
    return Response.json({ error: 'bad request' }, { status: 400 })
  }
  const db = adminDb()
  const household = (await db.doc(`households/${householdId}`).get()).data()
  const members = (household?.members as string[] | undefined) ?? []
  if (!members.includes(uid)) return Response.json({ error: 'not a member' }, { status: 403 })
  const partner = members.find((m) => m !== uid)
  if (!partner) return Response.json({ sent: 0 })

  const match = (await db.doc(`households/${householdId}/matches/${matchId}`).get()).data()
  if (!match) return Response.json({ sent: 0 })
  const actor = (household?.memberNames?.[uid] as string | undefined) ?? '伴侶'
  const title = event === 'invite' ? `🎮 ${actor} 邀請你玩小遊戲` : `🎮 ${actor} 已同意開局！`
  const body = event === 'invite' ? '按此打開小遊戲大廳查看並接受挑戰。' : '快點進入牌局開始對戰吧！'
  const sent = await pushToUser(partner, { title, body, tag: `game-${matchId}`, url: '/?page=games' })
  return Response.json({ sent })
}

/** 購物清單：app 1 分鐘內加咗嘅項目合併成一條；伺服器自己讀返項目，只講仲喺清單、由佢加嘅嘢。 */
async function notifyShopping(uid: string, householdId: string | undefined, itemIds: unknown) {
  const ids = Array.isArray(itemIds) ? [...new Set(itemIds)].filter((x): x is string => typeof x === 'string' && /^[\w-]{1,64}$/.test(x)) : []
  if (!householdId || !ids.length || ids.length > 50) return Response.json({ error: 'bad request' }, { status: 400 })

  const db = adminDb()
  const household = (await db.doc(`households/${householdId}`).get()).data()
  const members = (household?.members as string[] | undefined) ?? []
  if (!members.includes(uid)) return Response.json({ error: 'not a member' }, { status: 403 })
  const partner = members.find((m) => m !== uid)
  if (!partner) return Response.json({ sent: 0 })

  const snaps = await db.getAll(...ids.map((id) => db.doc(`households/${householdId}/shopping/${id}`)))
  const names = snaps
    .map((d) => d.data())
    .filter((it) => it && it.createdBy === uid && !it.done && !it.cleared)
    .map((it) => String(it!.name))
  if (!names.length) return Response.json({ sent: 0 })

  const actor = (household?.memberNames?.[uid] as string | undefined) ?? '伴侶'
  return Response.json({ sent: await pushToUser(partner, shoppingMessage(householdId, actor, names)) })
}

function shoppingMessage(householdId: string, actor: string, names: string[]): PushMessage {
  let body = `${actor} 加咗 ${names.length} 項：${names.join('、')}`
  if (body.length > 140) body = body.slice(0, 139) + '…'
  return { title: '🛒 購物清單', body, tag: `shopping-${householdId}`, url: '/?page=shopping' }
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
    const who = task.assignee === partner ? '指派給你' : task.assignee === 'both' ? '新增了一齊做的任務' : '新增了個人任務'
    msg = { title: `📋 ${task.title}`, body: `${actor} ${who}${due}`, tag: `task-${taskId}`, url: '/?page=tasks' }
  } else if (kind === 'assigned' && !task.done && (task.assignee === partner || task.assignee === 'both')) {
    msg = {
      title: `📋 ${task.title}`,
      body: task.assignee === 'both' ? `${actor} 改為一齊做${due}` : `${actor} 改派給你${due}`,
      tag: `task-${taskId}`,
      url: '/?page=tasks',
    }
  } else if (kind === 'completed' && task.done && task.doneBy === uid) {
    msg = { title: `✅ ${actor} 已完成任務`, body: task.title, tag: `task-${taskId}`, url: '/?page=tasks' }
  }
  if (msg && task.urgent && kind !== 'completed') msg = { ...msg, title: `🚨 緊急任務：${task.title}！` }
  return msg
}
