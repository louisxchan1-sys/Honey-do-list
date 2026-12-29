import { MatchRow } from './Games'
import { waitingOn, type Match } from '../lib/games'
import { useEffect, useMemo, useState } from 'react'
import type { User } from 'firebase/auth'
import { addTask, deleteTask, markUrgentSeen, toggleTask, updateTask } from '../lib/data'
import { describeDue, todayISO } from '../lib/dates'
import { haptic } from '../lib/haptics'
import { notifyPartner, refreshPushToken } from '../lib/push'
import type { PetDoc } from '../lib/pet'
import type { Household, Task, TaskInput } from '../lib/types'
import { Logo } from './Logo'
import { PetBadge } from './Pet'
import { SettingsSheet } from './SettingsSheet'
import { TaskItem } from './TaskItem'
import { TaskSheet } from './TaskSheet'
import { TogetherCard } from './Together'
import { UrgentPopup } from './UrgentPopup'

type Filter = 'all' | 'me' | 'partner' | 'both'

// Firestore writes resolve only once the server confirms; offline they stay pending.
// The UI updates from the local cache right away, so we never await them here.
const fire = (p: Promise<unknown>) => p.catch((e) => console.error(e))

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
const isToday = (t: Task) => {
  const d = t.doneAt?.toDate?.()
  return !!d && d.toDateString() === new Date().toDateString()
}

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

interface HomeProps {
  pet: PetDoc | null
  onOpenPet: () => void
  user: User
  household: Household
  matches: Match[] | null
  onOpenMatch: (id: string) => void
  tasks: Task[] | null
  /** A task to open right away (tapped in the chat). */
  openTask: string | null
  onOpened: () => void
  /** 「喺聊天室講」：帶住呢個任務去聊天室。 */
  onMention: (taskId: string) => void
}

export function Home({ matches, onOpenMatch, user, household, tasks, openTask, onOpened, onMention, pet, onOpenPet }: HomeProps) {
  const [tab, setTab] = useState<'open' | 'done'>('open')
  const [filter, setFilter] = useState<Filter>('all')
  const [editing, setEditing] = useState<Task | 'new' | null>(null)
  const [settings, setSettings] = useState(false)
  const [allRoutines, setAllRoutines] = useState(false)
  /** Jobs just ticked: they play the check animation before the write moves them. */
  const [popping, setPopping] = useState<Set<string>>(new Set())
  /** Urgent pop-ups closed this session (seenBy may take a moment to come back). */
  const [closed, setClosed] = useState<Set<string>>(new Set())

  const me = user.uid
  const challenges = (matches ?? []).filter(m => waitingOn(m).includes(me))
  const partner = household.members.find((m) => m !== me)
  const hid = household.id
  const today = todayISO()

  useEffect(() => {
    if (!openTask || !tasks) return
    const t = tasks.find((x) => x.id === openTask)
    if (t) setEditing(t)
    onOpened()
  }, [openTask, tasks, onOpened])

  useEffect(() => {
    refreshPushToken(me).catch((e) => console.warn('push token refresh failed', e))
  }, [me])

  const all = useMemo(() => tasks ?? [], [tasks])
  const urgent = all.filter((t) => t.urgent && !t.done)
  const routinesToday = all
    .filter((t) => t.repeat && ((!t.done && t.dueDate != null && t.dueDate <= today) || (t.done && isToday(t))))
    .sort((a, b) => Number(a.done) - Number(b.done) || (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))
  const routinesAll = all.filter((t) => t.repeat && !t.done).sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))

  const visible = useMemo(() => {
    const list = all.filter((t) => (tab === 'done' ? t.done : !t.done && !t.urgent && !t.repeat))
    return list.filter((t) =>
      filter === 'all' ? true
      : filter === 'both' ? t.assignee === 'both'
      : filter === 'me' ? t.assignee === me || t.assignee === 'both'
      : t.assignee === partner || t.assignee === 'both',
    )
  }, [all, tab, filter, me, partner])

  const doneSorted = [...visible].sort((a, b) => (b.doneAt?.toMillis() ?? Infinity) - (a.doneAt?.toMillis() ?? Infinity))

  // 對方發佈、自己未睇過嘅緊急任務：逐個彈。
  const popup = urgent.find((t) => t.createdBy !== me && !(t.seenBy ?? []).includes(me) && !closed.has(t.id))

  function save(input: TaskInput) {
    const forPartner = input.assignee !== me
    if (editing === 'new') {
      fire(addTask(hid, me, input).then((ref) => notifyPartner(hid, ref.id, 'created')))
    } else if (editing) {
      const id = editing.id
      const reassigned = forPartner && editing.assignee !== input.assignee
      fire(updateTask(hid, id, input, me, !!editing.urgent).then(() => { if (reassigned) return notifyPartner(hid, id, 'assigned') }))
    }
    haptic('success')
    setEditing(null)
  }

  function toggle(t: Task) {
    const next = tasks?.find((x) => x.id === t.nextId)
    const write = () => fire(toggleTask(hid, t, me, next).then(() => { if (!t.done) return notifyPartner(hid, t.id, 'completed') }))
    if (t.done) {
      haptic('tap')
      write()
      return
    }
    haptic('success')
    setPopping((s) => new Set(s).add(t.id))
    setTimeout(() => {
      write()
      setPopping((s) => { const n = new Set(s); n.delete(t.id); return n })
    }, 420)
  }

  const item = (t: Task) => (
    <TaskItem key={t.id} task={t} household={household} myUid={me} popping={popping.has(t.id)}
      onToggle={() => toggle(t)} onOpen={() => { haptic('tap'); setEditing(t) }} />
  )

  const now = new Date()
  const doneToday = routinesToday.filter((t) => t.done).length

  return (
    <div className="app">
      <header className="topbar">
        <div className="title-row">
          <Logo size={32} />
          <div>
            <h1>Honey-do</h1>
            <p className="muted small">星期{WEEKDAYS[now.getDay()]} {now.getMonth() + 1}月{now.getDate()}日</p>
          </div>
        </div>
        <button className="icon-btn tap" onClick={() => { haptic('tap'); setSettings(true) }} aria-label="設定">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></svg>
        </button>
      </header>

      {challenges.length > 0 && (
        <section className="game-section">
          <h3>未完成挑戰</h3>
          {challenges.map(m => <MatchRow key={m.id} m={m} me={me} household={household} onOpen={() => onOpenMatch(m.id)} />)}
        </section>
      )}
      <div className="together-home">
        <TogetherCard household={household} />
        <PetBadge pet={pet} onOpen={onOpenPet} />
      </div>

      {!partner && (
        <button className="banner" onClick={() => setSettings(true)}>
          伴侶未加入。邀請碼 <b>{household.inviteCode}</b>，按此查看
        </button>
      )}

      {(routinesToday.length > 0 || routinesAll.length > 0) && (
        <section className="routines">
          <div className="section-head">
            <h3>🔁 今日恆常</h3>
            <button className="link tap" onClick={() => { haptic('tap'); setAllRoutines(!allRoutines) }}>
              {routinesToday.length ? `${doneToday} / ${routinesToday.length} · ` : ''}{allRoutines ? '收起' : '全部 ›'}
            </button>
          </div>
          {routinesToday.length > 0 ? (
            <ul className="routine-row">
              {routinesToday.map((t) => (
                <li key={t.id}>
                  <button className={`routine-chip tap ${t.done || popping.has(t.id) ? 'ok' : ''} ${popping.has(t.id) ? 'popping' : ''}`}
                    onClick={() => toggle(t)} aria-label={`${t.title}${t.done ? '（已完成，按一下取消）' : ''}`}>
                    <span className="routine-ring">{t.done || popping.has(t.id) ? '✓' : [...t.title][0]}</span>
                    <span className="routine-name">{t.title}</span>
                    <span className="routine-who">{t.assignee === 'both' ? '一齊' : household.memberNames[t.assignee] ?? ''}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small routine-empty">今日冇恆常任務。</p>
          )}
          {allRoutines && (
            <ul className="list routine-list">
              {routinesAll.length ? routinesAll.map(item) : <p className="muted small">未有恆常任務。新增時揀「重複」就會喺度出現。</p>}
            </ul>
          )}
        </section>
      )}

      {urgent.length > 0 && (
        <section className="urgent-board" aria-label="緊急任務">
          <h3>🚨 緊急任務 {urgent.length}</h3>
          <ul>
            {urgent.map((t) => (
              <li key={t.id} className={`urgent-row ${popping.has(t.id) ? 'popping' : ''}`}>
                <button className="check" onClick={() => toggle(t)} aria-label="標示為完成">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 12.5 4 4 8-9" /></svg>
                </button>
                <button className="urgent-row-body tap" onClick={() => { haptic('tap'); setEditing(t) }}>
                  <b>{t.title}</b>
                  <small>
                    {t.assignee === 'both' ? '一齊' : household.memberNames[t.assignee] ?? ''}
                    {t.dueDate ? ` · ${describeDue(t.dueDate).label}` : ''}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="section-head general">
        <h3>一般任務</h3>
        <button className="link tap" onClick={() => { haptic('tap'); setEditing('new') }} aria-label="新增事項">＋ 新增事項</button>
      </div>
      <nav className="tabs">
        <button className={tab === 'open' ? 'on' : ''} onClick={() => { haptic('tap'); setTab('open') }}>未完成</button>
        <button className={tab === 'done' ? 'on' : ''} onClick={() => { haptic('tap'); setTab('done') }}>已完成</button>
      </nav>

      <div className="chips filter">
        {([
          ['all', '全部'],
          ['me', household.memberNames[me] ?? '我'],
          ...(partner ? [['partner', household.memberNames[partner] ?? '伴侶']] : []),
          ['both', '一齊'],
        ] as [Filter, string][]).map(([k, label]) => (
          <button key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => { haptic('tap'); setFilter(k) }}>{label}</button>
        ))}
      </div>

      <main className="list">
        {tasks === null ? (
          <p role="status" className="muted center loading">載入中…</p>
        ) : visible.length === 0 ? (
          <div className="empty">
            <p>{tab === 'open' ? '這裏沒有要做的事。' : '還未有完成的事項。'}</p>
            {tab === 'open' && <p className="muted small">按上方「＋ 新增事項」。</p>}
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

      {editing && (
        <TaskSheet household={household} myUid={me} task={editing === 'new' ? null : editing}
          onSave={save} onClose={() => setEditing(null)}
          onMention={editing !== 'new' && partner ? () => { haptic('tap'); const id = editing.id; setEditing(null); onMention(id) } : undefined}
          onDelete={editing !== 'new' ? () => { haptic('tap'); fire(deleteTask(hid, editing.id)); setEditing(null) } : undefined} />
      )}
      {settings && <SettingsSheet household={household} myUid={me} onClose={() => setSettings(false)} />}
      {popup && (
        <UrgentPopup task={popup} household={household}
          onClose={() => { setClosed((s) => new Set(s).add(popup.id)); fire(markUrgentSeen(hid, popup.id, me)) }} />
      )}
    </div>
  )
}
