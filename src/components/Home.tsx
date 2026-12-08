import { useEffect, useMemo, useState } from 'react'
import type { User } from 'firebase/auth'
import { addTask, deleteTask, toggleTask, updateTask, usePoints, useTasks } from '../lib/data'
import { scores as computeScores } from '../lib/points'
import { todayISO } from '../lib/dates'
import { notifyPartner, refreshPushToken } from '../lib/push'
import type { Household, Task, TaskInput } from '../lib/types'
import { Logo } from './Logo'
import { LevelUp, Scoreboard, useLevelUps } from './Scoreboard'
import { SettingsSheet } from './SettingsSheet'
import { TaskItem } from './TaskItem'
import { TaskSheet } from './TaskSheet'
import { TogetherCard } from './Together'

type Filter = 'all' | 'me' | 'partner' | 'both'

// Firestore writes resolve only once the server confirms; offline they stay pending.
// The UI updates from the local cache right away, so we never await them here.
const fire = (p: Promise<unknown>) => p.catch((e) => console.error(e))

function groupOpen(tasks: Task[]) {
  const today = todayISO()
  const soon = todayISO(3)
  const groups: { key: string; title: string; items: Task[] }[] = [
    { key: 'overdue', title: '已過期', items: [] },
    { key: 'today', title: '今日', items: [] },
    { key: 'soon', title: '這幾日', items: [] },
    { key: 'later', title: '之後', items: [] },
    { key: 'none', title: '無到期日', items: [] },
  ]
  const sorted = [...tasks].sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))
  for (const t of sorted) {
    const d = t.dueDate
    const g = !d ? 4 : d < today ? 0 : d === today ? 1 : d <= soon ? 2 : 3
    groups[g].items.push(t)
  }
  return groups.filter((g) => g.items.length)
}

export function Home({ user, household }: { user: User; household: Household }) {
  const tasks = useTasks(household.id)
  const [tab, setTab] = useState<'open' | 'done'>('open')
  const [filter, setFilter] = useState<Filter>('all')
  const [editing, setEditing] = useState<Task | 'new' | null>(null)
  const [settings, setSettings] = useState(false)

  const entries = usePoints(household.id)
  const scores = useMemo(() => (entries ? computeScores(entries, household.members) : null), [entries, household.members])
  const { levelUp, dismiss } = useLevelUps(household, scores)

  const me = user.uid
  const partner = household.members.find((m) => m !== me)
  const hid = household.id

  useEffect(() => {
    refreshPushToken(me).catch((e) => console.warn('push token refresh failed', e))
  }, [me])

  const visible = useMemo(() => {
    const list = (tasks ?? []).filter((t) => (tab === 'done' ? t.done : !t.done))
    return list.filter((t) =>
      filter === 'all' ? true
      : filter === 'both' ? t.assignee === 'both'
      : filter === 'me' ? t.assignee === me || t.assignee === 'both'
      : t.assignee === partner || t.assignee === 'both',
    )
  }, [tasks, tab, filter, me, partner])

  const openCount = (tasks ?? []).filter((t) => !t.done).length
  const doneSorted = [...visible].sort((a, b) => (b.doneAt?.toMillis() ?? Infinity) - (a.doneAt?.toMillis() ?? Infinity))

  function save(input: TaskInput) {
    const forPartner = input.assignee !== me
    if (editing === 'new') {
      fire(addTask(hid, me, input).then((ref) => notifyPartner(hid, ref.id, 'created')))
    } else if (editing) {
      const id = editing.id
      const reassigned = forPartner && editing.assignee !== input.assignee
      fire(updateTask(hid, id, input).then(() => { if (reassigned) return notifyPartner(hid, id, 'assigned') }))
    }
    setEditing(null)
  }

  const item = (t: Task) => (
    <TaskItem key={t.id} task={t} household={household} myUid={me}
      onToggle={() => fire(toggleTask(hid, t, me, household.members, tasks?.find((x) => x.id === t.nextId)).then(() => { if (!t.done) return notifyPartner(hid, t.id, 'completed') }))} onOpen={() => setEditing(t)} />
  )

  return (
    <div className="app">
      <header className="topbar">
        <div className="title-row">
          <Logo size={32} />
          <div>
            <h1>Honey-do</h1>
            <p className="muted small">{openCount ? `${openCount} 件未完成` : '全部搞掂 🎉'}</p>
          </div>
        </div>
        <button className="icon-btn" onClick={() => setSettings(true)} aria-label="設定">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></svg>
        </button>
      </header>

      <TogetherCard household={household} />

      {scores && <Scoreboard household={household} myUid={me} scores={scores} />}

      {!partner && (
        <button className="banner" onClick={() => setSettings(true)}>
          伴侶未加入。邀請碼 <b>{household.inviteCode}</b>，按此查看
        </button>
      )}

      <nav className="tabs">
        <button className={tab === 'open' ? 'on' : ''} onClick={() => setTab('open')}>未完成</button>
        <button className={tab === 'done' ? 'on' : ''} onClick={() => setTab('done')}>已完成</button>
      </nav>

      <div className="chips filter">
        {([
          ['all', '全部'],
          ['me', household.memberNames[me] ?? '我'],
          ...(partner ? [['partner', household.memberNames[partner] ?? '伴侶']] : []),
          ['both', '一齊'],
        ] as [Filter, string][]).map(([k, label]) => (
          <button key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{label}</button>
        ))}
      </div>

      <main className="list">
        {tasks === null ? (
          <p className="muted center">載入中…</p>
        ) : visible.length === 0 ? (
          <div className="empty">
            <p>{tab === 'open' ? '這裏沒有要做的事。' : '還未有完成的事項。'}</p>
            {tab === 'open' && <p className="muted small">按右下角「＋」新增第一件。</p>}
          </div>
        ) : tab === 'open' ? (
          groupOpen(visible).map((g) => (
            <section key={g.key}>
              <h3 className={`group ${g.key}`}>{g.title}</h3>
              <ul>{g.items.map(item)}</ul>
            </section>
          ))
        ) : (
          <ul>{doneSorted.map(item)}</ul>
        )}
      </main>

      <button className="fab" onClick={() => setEditing('new')} aria-label="新增事項">＋</button>

      {editing && (
        <TaskSheet household={household} myUid={me} task={editing === 'new' ? null : editing}
          onSave={save} onClose={() => setEditing(null)}
          onDelete={editing !== 'new' ? () => { fire(deleteTask(hid, editing.id)); setEditing(null) } : undefined} />
      )}
      {levelUp && <LevelUp {...levelUp} onClose={dismiss} />}
      {settings && <SettingsSheet household={household} myUid={me} onClose={() => setSettings(false)} />}
    </div>
  )
}
