import { useEffect, useMemo, useState } from 'react'
import type { User } from 'firebase/auth'
import { addTask, deleteTask, toggleTask, updateTask } from '../lib/data'
import { describeDue, todayISO } from '../lib/dates'
import { waitingOn, type Match } from '../lib/games'
import { haptic } from '../lib/haptics'
import { notifyPartner, refreshPushToken } from '../lib/push'
import type { PetDoc } from '../lib/pet'
import { fire } from '../lib/toast'
import type { Household, Task, TaskInput } from '../lib/types'
import { Logo } from './Logo'
import { MatchRow } from './MatchCards'
import { PetBadge } from './Pet'
import { SettingsSheet } from './SettingsSheet'
import { TaskItem } from './TaskItem'
import { TaskSheet } from './TaskSheet'
import { TogetherCard } from './Together'

type Filter = 'all' | 'me' | 'partner' | 'both'

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
const DONE_PAGE_SIZE = 30

function todayMeta(today: string) {
  const [y, m, d] = today.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  return `星期${WEEKDAYS[dt.getDay()]} ${m}月${d}日`
}

const isDoneOn = (t: Task, today: string) => {
  const d = t.doneAt?.toDate?.()
  if (!d) return false
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` === today
}

function groupOpen(tasks: Task[], today: string) {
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
  /** 由聊天室或日曆點開的任務 id。 */
  openTask: string | null
  onOpened: () => void
  /** 由日曆直接新增指定到期日的任務。 */
  newTaskDate?: string | null
  onNewTaskHandled?: () => void
  /** 「在聊天室討論」：帶著任務前往聊天室。 */
  onMention: (taskId: string) => void
}

export function Home({
  matches, onOpenMatch, user, household, tasks,
  openTask, onOpened, newTaskDate, onNewTaskHandled, onMention, pet, onOpenPet,
}: HomeProps) {
  const [tab, setTab] = useState<'open' | 'done'>('open')
  const [filter, setFilter] = useState<Filter>('all')
  const [queryText, setQueryText] = useState('')
  const [showSearch, setShowSearch] = useState(false)
  const [doneLimit, setDoneLimit] = useState(DONE_PAGE_SIZE)
  const [editing, setEditing] = useState<Task | 'new' | null>(null)
  const [settings, setSettings] = useState(false)
  const [allRoutines, setAllRoutines] = useState(false)
  /** 剛勾選的任務：播放打勾動畫期間停用按鈕防止連點重複寫入。 */
  const [popping, setPopping] = useState<Set<string>>(new Set())

  const me = user.uid
  const challenges = (matches ?? []).filter((m) => waitingOn(m).includes(me))
  const partner = household.members.find((m) => m !== me)
  const hid = household.id
  const today = todayISO()

  useEffect(() => {
    refreshPushToken(me).catch((e) => console.warn('push token refresh failed', e))
  }, [me])

  // 派生外部帶入的彈窗（避免在 useEffect 同步呼叫 setState 觸發重複渲染）。
  const linkedTask = openTask && tasks ? tasks.find((x) => x.id === openTask) ?? null : null
  const activeSheet: Task | 'new' | null = editing ?? linkedTask ?? (newTaskDate ? 'new' : null)
  const sheetInitialDueDate = !editing && !linkedTask && newTaskDate ? newTaskDate : null

  function closeSheet() {
    setEditing(null)
    if (openTask) onOpened()
    if (newTaskDate) onNewTaskHandled?.()
  }

  const all = useMemo(() => tasks ?? [], [tasks])

  const matchMember = (t: Task) =>
    filter === 'all' ? true
    : filter === 'both' ? t.assignee === 'both'
    : filter === 'me' ? t.assignee === me || t.assignee === 'both'
    : t.assignee === partner || t.assignee === 'both'

  const q = queryText.trim().toLowerCase()
  const matchQuery = (t: Task) => !q || t.title.toLowerCase().includes(q) || t.note.toLowerCase().includes(q)

  // 非恆常的未完成緊急任務（恆常若標緊急則在恆常卡顯示 🚨 徽章，避免重複兩處）。
  const urgent = all.filter((t) => t.urgent && !t.done && !t.repeat && matchMember(t) && matchQuery(t))
  const routinesToday = all
    .filter((t) => t.repeat && matchMember(t) && matchQuery(t) && ((!t.done && t.dueDate != null && t.dueDate <= today) || (t.done && isDoneOn(t, today))))
    .sort((a, b) => Number(a.done) - Number(b.done) || (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))
  const routinesAll = all
    .filter((t) => t.repeat && !t.done && matchMember(t) && matchQuery(t))
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))

  const visible = useMemo(() => {
    const list = all.filter((t) => (tab === 'done' ? t.done : !t.done && !t.urgent && !t.repeat))
    return list.filter((t) => matchMember(t) && matchQuery(t))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, tab, filter, me, partner, q])

  const doneSorted = useMemo(
    () => [...visible].sort((a, b) => (b.doneAt?.toMillis() ?? Infinity) - (a.doneAt?.toMillis() ?? Infinity)),
    [visible],
  )
  const doneVisible = doneSorted.slice(0, doneLimit)

  function save(input: TaskInput) {
    const forPartner = input.assignee !== me
    if (activeSheet === 'new') {
      fire(addTask(hid, me, input).then((ref) => notifyPartner(hid, ref.id, 'created')), '未能新增任務，請稍後再試。')
    } else if (activeSheet) {
      const id = activeSheet.id
      const reassigned = forPartner && activeSheet.assignee !== input.assignee
      fire(
        updateTask(hid, id, input, me, !!activeSheet.urgent).then(() => { if (reassigned) return notifyPartner(hid, id, 'assigned') }),
        '未能更新任務，請稍後再試。',
      )
    }
    haptic('success')
    closeSheet()
  }

  function toggle(t: Task) {
    if (popping.has(t.id)) return
    const next = tasks?.find((x) => x.id === t.nextId)
    const write = () => fire(
      toggleTask(hid, t, me, next).then(() => { if (!t.done) return notifyPartner(hid, t.id, 'completed') }),
      '未能更新任務狀態，請稍後再試。',
    )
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

  const doneToday = routinesToday.filter((t) => t.done).length
  const compactRoutines = routinesToday.length > 0 && routinesToday.length <= 2

  return (
    <div className="app">
      <header className="topbar">
        <div className="title-row">
          <Logo size={32} />
          <div>
            <h1>Honey-do</h1>
            <p className="muted small">{todayMeta(today)}</p>
          </div>
        </div>
        <div className="topbar-actions">
          {all.length >= 6 && (
            <button
              className={`icon-btn tap${showSearch ? ' active-icon' : ''}`}
              onClick={() => { haptic('tap'); setShowSearch((s) => !s); if (showSearch) setQueryText('') }}
              aria-label="搜尋任務"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></svg>
            </button>
          )}
          <button className="icon-btn add tap" onClick={() => { haptic('tap'); setEditing('new') }} aria-label="新增任務">＋</button>
          <button className="icon-btn tap" onClick={() => { haptic('tap'); setSettings(true) }} aria-label="設定">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></svg>
          </button>
        </div>
      </header>

      {showSearch && (
        <div className="home-search">
          <input
            className="field"
            type="search"
            placeholder="搜尋任務標題或備註…"
            value={queryText}
            autoFocus
            onChange={(e) => setQueryText(e.target.value)}
            aria-label="搜尋任務"
          />
        </div>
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

      {challenges.length > 0 && (
        <section className="game-section">
          <h3>未完成挑戰</h3>
          {challenges.map((m) => <MatchRow key={m.id} m={m} me={me} household={household} onOpen={() => onOpenMatch(m.id)} />)}
        </section>
      )}

      <div className="chips filter home-member-filter">
        {([
          ['all', '全部'],
          ['me', household.memberNames[me] ?? '我'],
          ...(partner ? [['partner', household.memberNames[partner] ?? '伴侶']] : []),
          ...(partner ? [['both', '一齊']] : []),
        ] as [Filter, string][]).map(([k, label]) => (
          <button key={k} className={`chip ${filter === k ? 'on' : ''}`} onClick={() => { haptic('tap'); setFilter(k) }}>{label}</button>
        ))}
      </div>

      {(routinesToday.length > 0 || routinesAll.length > 0) && (
        <section className="routines">
          <div className="section-head">
            <h3>🔁 今日恆常</h3>
            <button className="link tap" onClick={() => { haptic('tap'); setAllRoutines(!allRoutines) }}>
              {routinesToday.length ? `${doneToday} / ${routinesToday.length} · ` : ''}{allRoutines ? '收起' : '全部 ›'}
            </button>
          </div>
          {routinesToday.length > 0 ? (
            <ul className={`routine-row${compactRoutines ? ' compact' : ''}`}>
              {routinesToday.map((t) => (
                <li key={t.id} className="routine-card-wrap">
                  <button
                    className={`routine-chip tap ${compactRoutines ? 'compact' : ''} ${t.done || popping.has(t.id) ? 'ok' : ''} ${popping.has(t.id) ? 'popping' : ''}`}
                    disabled={popping.has(t.id)}
                    onClick={() => toggle(t)}
                    aria-label={`${t.title}${t.done ? '（已完成，按一下取消）' : ''}`}
                  >
                    <span className="routine-ring">{t.done || popping.has(t.id) ? '✓' : t.urgent ? '🚨' : [...t.title][0]}</span>
                    <span className="routine-info">
                      <span className="routine-name">{t.title}</span>
                      <span className="routine-who">{t.assignee === 'both' ? '一齊' : household.memberNames[t.assignee] ?? ''}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="routine-edit tap"
                    onClick={() => { haptic('tap'); setEditing(t) }}
                    aria-label={`修改恆常任務：${t.title}`}
                  >
                    ✎
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small routine-empty">今日未有恆常任務。</p>
          )}
          {allRoutines && (
            <ul className="list routine-list">
              {routinesAll.length ? routinesAll.map(item) : <p className="muted small">未有恆常任務，新增任務時選擇「重複」即可顯示。</p>}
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
                <button className="check" disabled={popping.has(t.id)} onClick={() => toggle(t)} aria-label="標示為完成">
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
      </div>
      <nav className="tabs">
        <button className={tab === 'open' ? 'on' : ''} onClick={() => { haptic('tap'); setTab('open') }}>未完成</button>
        <button className={tab === 'done' ? 'on' : ''} onClick={() => { haptic('tap'); setTab('done') }}>已完成</button>
      </nav>

      <main className="list">
        {tasks === null ? (
          <p role="status" className="muted center loading">載入中…</p>
        ) : visible.length === 0 ? (
          <div className="empty">
            <p>{q ? '找不到符合關鍵字的任務。' : tab === 'open' ? '這裏暫時沒有要做的任務。' : '尚未有已完成的任務。'}</p>
            {tab === 'open' && !q && <p className="muted small">按右上角「＋」新增任務。</p>}
          </div>
        ) : tab === 'open' ? (
          groupOpen(visible, today).map((g) => (
            <section key={g.key}>
              <h3 className={`group ${g.key}`}>{g.title}</h3>
              <ul>{g.items.map(item)}</ul>
            </section>
          ))
        ) : (
          <>
            <ul>{doneVisible.map(item)}</ul>
            {doneSorted.length > doneVisible.length && (
              <div className="center-more">
                <button type="button" className="btn ghost" onClick={() => setDoneLimit((n) => n + DONE_PAGE_SIZE)}>
                  顯示更多（尚餘 {doneSorted.length - doneVisible.length} 項）
                </button>
              </div>
            )}
          </>
        )}
      </main>

      {activeSheet && (
        <TaskSheet
          household={household}
          myUid={me}
          task={activeSheet === 'new' ? null : activeSheet}
          initialDueDate={sheetInitialDueDate}
          onSave={save}
          onClose={closeSheet}
          onMention={activeSheet !== 'new' && partner ? () => { haptic('tap'); const id = activeSheet.id; closeSheet(); onMention(id) } : undefined}
          onDelete={activeSheet !== 'new' ? () => { haptic('tap'); fire(deleteTask(hid, activeSheet.id), '未能刪除任務。'); closeSheet() } : undefined}
        />
      )}
      {settings && <SettingsSheet household={household} myUid={me} onClose={() => setSettings(false)} />}
    </div>
  )
}
