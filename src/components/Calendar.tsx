import { useEffect, useMemo, useState } from 'react'
import type { User } from 'firebase/auth'
import type { Household, Task } from '../lib/types'
import { todayISO } from '../lib/dates'
import {
  WEEKDAYS, addDays, dateLabel, itemsOn, monthGrid, shiftMonth, timeLabel, whoOn,
  type CalEvent, type CalStatus, type CalTask, type DayItem, type View, type Who,
} from '../lib/calendar'
import { SettingsSheet } from './SettingsSheet'
import { cachedPeople, connectGoogle, finishGoogle, useCalendar } from '../lib/gcal'
import { haptic } from '../lib/haptics'
import { useEscape } from '../lib/useEscape'

const STATUS_TEXT: Record<Exclude<CalStatus, 'ok'>, string> = {
  none: '未連接 Google 日曆',
  reauth: '需重新連接 Google 日曆',
  error: '未能讀取 Google 日曆',
}

function initialGcalNotice(gcal: string | null) {
  if (gcal === 'noscope') return '連接時須勾選「查看你的日曆」，請再試一次。'
  if (gcal === 'error') return '連接未能完成，請再試一次。'
  return ''
}

export function Calendar({ user, household, tasks, gcal, onOpenTask, onAddTaskForDate }: {
  user: User
  household: Household
  tasks: Task[] | null | undefined
  /** ?gcal=… that Google's consent screen sent us back with. */
  gcal: string | null
  onOpenTask: (id: string) => void
  onAddTaskForDate?: (iso: string) => void
}) {
  const me = user.uid
  const today = todayISO()
  const partnerUid = household.members.find((m) => m !== me)
  const names: Record<Who, string> = { me: household.memberNames[me] ?? '我', partner: (partnerUid && household.memberNames[partnerUid]) || '對方' }

  const [view, setView] = useState<View>(partnerUid ? 'both' : 'me')
  const [month, setMonth] = useState(today.slice(0, 7))
  const [sel, setSel] = useState(today)
  const [open, setOpen] = useState<(CalEvent & { who: Who }) | null>(null)
  const [version, setVersion] = useState(0)
  const [settings, setSettings] = useState(false)
  const [notice, setNotice] = useState(() => initialGcalNotice(gcal))

  // Back from Google's consent screen: tie the consent to this account, then reload.
  useEffect(() => {
    if (!gcal || gcal === 'error' || gcal === 'noscope') return
    finishGoogle(gcal)
      .then(() => { setNotice('已連接 Google 日曆 ✓'); setVersion((v) => v + 1) })
      .catch(() => setNotice('連接逾時，請再按一次「連接」。'))
  }, [gcal])

  const grid = useMemo(() => monthGrid(month), [month])
  const from = grid[0].iso, to = grid[grid.length - 1].iso
  const { people, stale, loading, failed, hasCache } = useCalendar(household.id, from, to, version)
  const showsToday = from <= today && today <= to
  const todayPeople = (showsToday ? people : cachedPeople(household.id, monthGrid(today.slice(0, 7))[0].iso)) ?? people

  const calTasks = useMemo<CalTask[]>(() => (tasks ?? [])
    .filter((t) => !t.done && t.dueDate)
    .map((t) => ({ id: t.id, title: t.title, date: t.dueDate!, who: t.assignee === 'both' ? 'both' : t.assignee === me ? 'me' : 'partner' })),
  [tasks, me])

  const effectiveView: View = partnerUid ? view : 'me'
  const items = itemsOn(sel, today, effectiveView, people, calTasks)
  const todayItems = itemsOn(today, today, partnerUid ? 'both' : 'me', todayPeople, calTasks)
  const together = todayItems.filter((i) => i.kind === 'task' && i.who === 'both')

  const whoCols: Who[] = partnerUid ? ['me', 'partner'] : ['me']
  const viewOptions: [View, string][] = partnerUid ? [['me', '我'], ['partner', '對方'], ['both', '兩個人']] : []

  async function connect() {
    try { await connectGoogle() } catch { setNotice('暫時未能連接 Google 日曆，請稍後再試。') }
  }

  function pick(iso: string) {
    haptic('tap')
    setSel(iso)
    if (!iso.startsWith(month)) setMonth(iso.slice(0, 7))
  }

  const statusLine = loading
    ? '更新中…'
    : stale && hasCache
      ? '離線：顯示上次資料'
      : failed
        ? '未能連接 Google 日曆'
        : ''

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <h1>行事曆</h1>
          {statusLine && <p className="muted small">{statusLine}</p>}
        </div>
        <div className="cal-actions">
          <button className={`icon-btn tap${loading ? ' spin' : ''}`} disabled={loading} aria-label="刷新日曆"
            onClick={() => { haptic('tap'); setVersion((v) => v + 1) }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></svg>
          </button>
          <button className="icon-btn tap" aria-label="設定日曆" onClick={() => { haptic('tap'); setSettings(true) }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></svg>
          </button>
        </div>
      </header>
      {settings && <SettingsSheet household={household} myUid={user.uid} onClose={() => { setSettings(false); setVersion((v) => v + 1) }} />}
      {notice && <p className="cal-notice" onClick={() => setNotice('')}>{notice}</p>}

      <section className="cal-today">
        <p className="cal-today-head">☀️ 今日 {dateLabel(today)}</p>
        <div className={`cal-cols${whoCols.length === 1 ? ' single' : ''}`}>
          {whoCols.map((who) => (
            <div key={who} className={`cal-col ${who}`}>
              <p className="cal-col-name">{names[who]}</p>
              <Bullets items={todayItems.filter((i) => i.who === who)} today={today} onOpenTask={onOpenTask} onOpenEvent={setOpen} />
              {todayPeople[who].status !== 'ok' && (
                <p className="cal-status">
                  {STATUS_TEXT[todayPeople[who].status as Exclude<CalStatus, 'ok'>]}
                  {who === 'me' && todayPeople.me.status !== 'error' && <button className="link" onClick={connect}>連接</button>}
                </p>
              )}
            </div>
          ))}
        </div>
        {together.length > 0 && (
          <p className="cal-together">
            👫 一齊：
            {together.map((t, idx) => (
              <span key={t.id}>
                {idx > 0 && '、'}
                <button type="button" className="cal-inline-link" onClick={() => onOpenTask(t.id)}>{t.title}</button>
              </span>
            ))}
          </p>
        )}
      </section>

      {viewOptions.length > 0 && (
        <div className="tabs">
          {viewOptions.map(([v, label]) => (
            <button key={v} className={effectiveView === v ? 'on' : ''} onClick={() => setView(v)}>{label}</button>
          ))}
        </div>
      )}

      <section className="cal-month">
        <div className="cal-month-head">
          <button className="icon-btn" aria-label="上個月" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <b>{month.slice(0, 4)} 年 {Number(month.slice(5))} 月</b>
          <button className="icon-btn" aria-label="下個月" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>
        <div className="cal-grid">
          {WEEKDAYS.map((w) => <span key={w} className="cal-wd">{w}</span>)}
          {grid.map(({ iso, inMonth }) => (
            <button key={iso} aria-label={dateLabel(iso)} aria-pressed={iso === sel}
              className={`cal-day${inMonth ? '' : ' out'}${iso === sel ? ' sel' : ''}${iso === today ? ' today' : ''}`} onClick={() => pick(iso)}>
              {Number(iso.slice(8))}
              <span className="cal-dots">{[...whoOn(iso, effectiveView, people, calTasks, today)].map((w) => <i key={w} className={w} />)}</span>
            </button>
          ))}
        </div>
        {month !== today.slice(0, 7) && <button className="link cal-back" onClick={() => pick(today)}>返回今日</button>}
      </section>

      <div className="section-head cal-day-head">
        <p className="group cal-group">{sel === today ? '今日' : dateLabel(sel)}</p>
        {onAddTaskForDate && (
          <button type="button" className="link tap" onClick={() => { haptic('tap'); onAddTaskForDate(sel) }}>
            ＋ 新增此日任務
          </button>
        )}
      </div>
      <ul className="list cal-list">
        {items.length ? items.map((i) => (
          <Row key={`${i.kind}-${i.kind === 'event' ? i.who : ''}-${i.id}`} item={i} sel={sel} today={today} names={names}
            onClick={() => (i.kind === 'task' ? onOpenTask(i.id) : setOpen(i))} />
        )) : <li className="muted center">這日沒有安排</li>}
      </ul>

      {open && <EventSheet event={open} date={sel} name={names[open.who]} onClose={() => setOpen(null)} />}
    </div>
  )
}

function Bullets({
  items,
  today,
  onOpenTask,
  onOpenEvent,
}: {
  items: DayItem[]
  today: string
  onOpenTask: (id: string) => void
  onOpenEvent: (e: CalEvent & { who: Who }) => void
}) {
  if (!items.length) return <p className="muted small">今日沒有安排</p>
  return (
    <ul>
      {items.map((i) => i.kind === 'event' ? (
        <li key={i.id}>
          <button type="button" className="cal-bullet-btn" onClick={() => onOpenEvent(i)}>
            <b>{timeLabel(i, today).split('–')[0]}</b> {i.title}
          </button>
        </li>
      ) : (
        <li key={i.id}>
          <button type="button" className="cal-bullet-btn" onClick={() => onOpenTask(i.id)}>
            ☐ {i.title}{i.date < today && <em> 過期</em>}
          </button>
        </li>
      ))}
    </ul>
  )
}

function Row({ item, sel, today, names, onClick }: { item: DayItem; sel: string; today: string; names: Record<Who, string>; onClick: () => void }) {
  const who = item.who
  const tag = who === 'both' ? '兩個人' : names[who]
  if (item.kind === 'task') {
    return (
      <li className={`cal-row todo ${who}`}>
        <button onClick={onClick}>
          <span className="cal-check" />
          <span className="cal-title">{item.title}</span>
          <span className="cal-who">{tag}{item.date < today && ' · 過期'}</span>
        </button>
      </li>
    )
  }
  return (
    <li className={`cal-row ${who}${item.busy ? ' busy' : ''}`}>
      <button onClick={onClick}>
        <span className="cal-time">{timeLabel(item, sel)}</span>
        <span className="cal-title">{item.title}{item.location && <small> · {item.location}</small>}</span>
        <span className="cal-who">{tag}</span>
      </button>
    </li>
  )
}

function EventSheet({ event, date, name, onClose }: { event: CalEvent & { who: Who }; date: string; name: string; onClose: () => void }) {
  useEscape(onClose)
  const endInclusive = event.allDay ? addDays(event.end, -1) : event.end.slice(0, 10)
  const multiDay = event.start.slice(0, 10) < endInclusive
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={event.title}>
        <div className="sheet-handle" />
        <h2>{event.title}</h2>
        <p className={`cal-who-line ${event.who}`}>{name}</p>
        <p>{dateLabel(date)}　{timeLabel(event, date)}</p>
        {multiDay && (
          <p className="muted small">
            由 {event.allDay ? dateLabel(event.start) : event.start.replace('T', ' ')} 至 {event.allDay ? dateLabel(endInclusive) : event.end.replace('T', ' ')}
          </p>
        )}
        {event.location && <p>📍 {event.location}</p>}
        {event.busy && <p className="muted small">對方在 Google 日曆設為私人日程，只顯示時間。</p>}
        <div className="sheet-actions">
          {event.link && <a className="btn ghost cal-open" href={event.link} target="_blank" rel="noreferrer">在 Google 日曆開啟</a>}
          <button className="btn primary" onClick={onClose}>完成</button>
        </div>
      </div>
    </div>
  )
}
