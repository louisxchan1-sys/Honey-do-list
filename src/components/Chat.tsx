import { MatchCard } from './Games'
import type { Match } from '../lib/games'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { User } from 'firebase/auth'
import {
  MAX_TEXT, REACTIONS, lastReadByPartner, markChatActive, markChatInactive, reactTo, sendMessage, unsendMessage,
  type ChatRead, type Message,
} from '../lib/chat'
import { describeDue, todayISO } from '../lib/dates'
import { haptic } from '../lib/haptics'
import { notifyChat } from '../lib/push'
import type { Household, Task } from '../lib/types'

const fire = (p: Promise<unknown>) => p.catch((e) => console.error(e))
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
const FIVE_MIN = 5 * 60 * 1000
const URL_RE = /(https?:\/\/[^\s]+)/g

function renderLinkedText(text: string) {
  const parts = text.split(URL_RE)
  if (parts.length === 1) return text
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <a
        key={idx}
        className="msg-link"
        href={part}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => e.stopPropagation()}
      >
        {part}
      </a>
    ) : (
      part
    ),
  )
}

const timeOf = (m: Message) => m.createdAt?.toDate?.() ?? new Date()
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
function dayLabel(d: Date) {
  const today = new Date()
  const yest = new Date(Date.now() - 86400000)
  if (d.toDateString() === today.toDateString()) return '今日'
  if (d.toDateString() === yest.toDateString()) return '昨日'
  const y = d.getFullYear() !== today.getFullYear() ? `${d.getFullYear()}年` : ''
  return `${y}${d.getMonth() + 1}月${d.getDate()}日（${WEEKDAYS[d.getDay()]}）`
}

interface Props {
  user: User
  household: Household
  messages: Message[] | null
  reads: Record<string, ChatRead>
  matches: Match[] | null
  onOpenMatch: (id: string) => void
  tasks: Task[] | null
  /** A task to quote in the next message (from 「喺聊天室講」). */
  mention: string | null
  setMention: (id: string | null) => void
  onOpenTask: (id: string) => void
}

/** 引用任務：實時顯示任務狀態，撳落去打開任務。 */
export function TaskCard({ taskId, tasks, household, onOpen }: { taskId: string; tasks: Task[] | null; household: Household; onOpen?: () => void }) {
  const t = tasks?.find((x) => x.id === taskId)
  if (!t) {
    return <div className="mention gone">{tasks === null ? '載入中…' : '任務已刪除'}</div>
  }
  const due = t.dueDate ? describeDue(t.dueDate) : null
  const status = t.done ? { label: '✓ 已完成', tone: 'done' }
    : t.dueDate && t.dueDate < todayISO() ? { label: '已過期', tone: 'overdue' }
    : due ? { label: due.label === '今日' ? '今日到期' : due.label === '明日' ? '明日到期' : `${due.label}到期`, tone: due.tone }
    : { label: '未完成', tone: 'later' }
  const who = t.assignee === 'both' ? '一齊' : household.memberNames[t.assignee] ?? ''
  const inner = (
    <>
      <span className="mention-icon">{t.urgent && !t.done ? '🚨' : t.repeat ? '🔁' : '📋'}</span>
      <span className="mention-body">
        <b>{t.title}</b>
        <small>{who}<span className={`mention-status ${status.tone}`}> · {status.label}</span></small>
      </span>
    </>
  )
  const cls = `mention ${t.done ? 'is-done' : ''}`
  return onOpen
    ? <button type="button" className={`${cls} tap`} onClick={(e) => { e.stopPropagation(); onOpen() }}>{inner}<span className="mention-go">›</span></button>
    : <div className={cls}>{inner}</div>
}

export function Chat({ matches, onOpenMatch, user, household, messages, reads, tasks, mention, setMention, onOpenTask }: Props) {
  const me = user.uid
  const hid = household.id
  const partner = household.members.find((m) => m !== me)
  const partnerName = partner ? household.memberNames[partner] ?? '伴侶' : ''
  const [text, setText] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [confirmUnsend, setConfirmUnsend] = useState(false)
  const [picking, setPicking] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const stick = useRef(true) // keep the view pinned to the newest message

  // 已讀＋「正喺聊天室」：睇緊嘅時候對方發訊息唔使推送。
  const count = messages?.length ?? 0
  const lastId = messages?.[count - 1]?.id
  useEffect(() => {
    if (!partner) return
    const active = () => document.visibilityState === 'visible'
    const ping = () => { if (active()) fire(markChatActive(hid, me)) }
    const onVis = () => (active() ? ping() : fire(markChatInactive(hid, me)))
    ping()
    const timer = setInterval(ping, 30000)
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', onVis)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pagehide', onVis)
      fire(markChatInactive(hid, me))
    }
  }, [hid, me, partner])
  useEffect(() => {
    if (partner && lastId && document.visibilityState === 'visible') fire(markChatActive(hid, me))
  }, [hid, me, partner, lastId])

  // Scroll to the newest message when it arrives, unless the person scrolled up to read.
  useLayoutEffect(() => {
    const el = listRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [count, lastId, mention])

  // Bring the composer into view on iPhone when the keyboard opens.
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const fit = () => {
      const typing = vv.height < window.innerHeight - 120
      if (typing) {
        document.documentElement.style.setProperty('--vvh', `${vv.height}px`)
        document.documentElement.style.setProperty('--vvt', `${Math.max(0, vv.offsetTop)}px`)
      } else {
        document.documentElement.style.removeProperty('--vvh')
        document.documentElement.style.removeProperty('--vvt')
      }
      // Keyboard up (iPhone keeps innerHeight, shrinks the visual viewport): hide the tab bar under it.
      document.body.classList.toggle('typing', typing)
      window.scrollTo(0, 0)
      if (stick.current && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight
    }
    fit()
    vv.addEventListener('resize', fit)
    vv.addEventListener('scroll', fit)
    return () => {
      vv.removeEventListener('resize', fit)
      vv.removeEventListener('scroll', fit)
      document.documentElement.style.removeProperty('--vvh')
      document.documentElement.style.removeProperty('--vvt')
      document.body.classList.remove('typing')
    }
  }, [])

  function send() {
    const body = text.trim()
    if ((!body && !mention) || !partner) return
    haptic('tap')
    stick.current = true
    const taskId = mention
    fire(sendMessage(hid, me, body, taskId).then((ref) => notifyChat(hid, ref.id)))
    setText('')
    setMention(null)
    inputRef.current?.focus()
  }

  /** Tapping send keeps the keyboard up (and the layout still) instead of blurring the input first. */
  const keepFocus = (e: { preventDefault: () => void }) => e.preventDefault()

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends on a computer; on a phone it makes a new line. Never while picking Chinese characters.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) {
      e.preventDefault()
      send()
    }
  }

  function select(m: Message) {
    if (m.unsent) return
    haptic('tap')
    setConfirmUnsend(false)
    setSelected(selected === m.id ? null : m.id)
  }

  function react(m: Message, emoji: string) {
    haptic('tap')
    fire(reactTo(hid, m.id, me, m.reactions?.[me] === emoji ? null : emoji))
    setSelected(null)
  }

  function unsend(m: Message) {
    if (!confirmUnsend) return setConfirmUnsend(true)
    haptic('tap')
    fire(unsendMessage(hid, m.id))
    setSelected(null)
    setConfirmUnsend(false)
  }

  const readId = messages ? lastReadByPartner(messages, me, partner ? reads[partner] : undefined) : null

  const openTasks = (tasks ?? []).filter((t) => !t.done)
    .sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))
  const recentDone = (tasks ?? []).filter((t) => t.done)
    .sort((a, b) => (b.doneAt?.toMillis() ?? 0) - (a.doneAt?.toMillis() ?? 0)).slice(0, 8)

  return (
    <div className="chat-page">
      <header className="topbar chat-top">
        <div>
          <h1>聊天室</h1>
          {partner && <p className="muted small">同 {partnerName}</p>}
        </div>
      </header>

      <div className="chat-list" ref={listRef}
        onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80 }}
        onClick={(e) => { if (e.target === e.currentTarget) setSelected(null) }}>
        {!partner ? (
          <div className="chat-empty">
            <p className="chat-empty-icon">💬</p>
            <p>等對方加入</p>
            <p className="muted small">將邀請碼交俾對方，加入之後就可以喺度傾偈。</p>
            <div className="invite-code">{household.inviteCode}</div>
          </div>
        ) : messages === null ? (
          <p role="status" className="muted center loading">載入中…</p>
        ) : messages.length === 0 ? (
          <div className="chat-empty">
            <p className="chat-empty-icon">💬</p>
            <p>同 {partnerName} 講第一句啦</p>
            <p className="muted small">可以按「＋」引用一個任務。</p>
          </div>
        ) : (
          messages.map((m, i) => {
            const prev = messages[i - 1]
            const next = messages[i + 1]
            const t = timeOf(m)
            const newDay = !prev || timeOf(prev).toDateString() !== t.toDateString()
            const mine = m.from === me
            const showTime = !next || next.from !== m.from || timeOf(next).getTime() - t.getTime() > FIVE_MIN || m.id === readId
            const reacts = Object.entries(m.reactions ?? {})
            return (
              <div key={m.id}>
                {newDay && <div className="chat-day">{dayLabel(t)}</div>}
                <div className={`msg ${mine ? 'mine' : 'theirs'} ${showTime ? 'tail' : ''}`}>
                  {m.unsent ? (
                    <div className="bubble unsent">{mine ? '你' : partnerName}收回咗一條訊息</div>
                  ) : (
                    <div className={`bubble ${selected === m.id ? 'selected' : ''}`} onClick={() => select(m)}>
                      {m.matchId && (
                        <MatchCard id={m.matchId} matches={matches} me={me} household={household}
                          onOpen={() => onOpenMatch(m.matchId!)} />
                      )}
                      {m.taskId && (
                        <TaskCard taskId={m.taskId} tasks={tasks} household={household}
                          onOpen={() => onOpenTask(m.taskId!)} />
                      )}
                      {m.text && <p className="msg-text">{renderLinkedText(m.text)}</p>}
                    </div>
                  )}
                  {reacts.length > 0 && !m.unsent && (
                    <button className="msg-reacts" onClick={() => select(m)}>
                      {reacts.map(([uid, e]) => <span key={uid} className={uid === me ? 'mine' : ''}>{e}</span>)}
                    </button>
                  )}
                  {selected === m.id && (
                    <div className="msg-actions">
                      {REACTIONS.map((e) => (
                        <button key={e} className={`tap ${m.reactions?.[me] === e ? 'on' : ''}`} onClick={() => react(m, e)}>{e}</button>
                      ))}
                      {mine && (
                        <button className={`unsend tap ${confirmUnsend ? 'confirm' : ''}`} onClick={() => unsend(m)}>
                          {confirmUnsend ? '確定收回？' : '收回'}
                        </button>
                      )}
                    </div>
                  )}
                  {showTime && (
                    <small className="msg-time">
                      {m.createdAt ? hhmm(t) : '傳送中…'}
                      {mine && m.id === readId ? ' · 已讀' : ''}
                    </small>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>

      <div className="composer">
        {mention && (
          <div className="composer-mention">
            <TaskCard taskId={mention} tasks={tasks} household={household} />
            <button className="mention-x" onMouseDown={keepFocus} onClick={() => setMention(null)} aria-label="取消引用">✕</button>
          </div>
        )}
        <div className="composer-row">
          <button className="composer-plus tap" disabled={!partner} onClick={() => { haptic('tap'); setPicking(true) }} aria-label="引用任務">＋</button>
          <textarea ref={inputRef} className="composer-input" rows={1} value={text} maxLength={MAX_TEXT}
            placeholder={partner ? '輸入訊息' : '等對方加入'} disabled={!partner}
            onChange={(e) => setText(e.target.value)} onKeyDown={onKey}
            onFocus={() => { stick.current = true }} />
          <button className="composer-send tap" onMouseDown={keepFocus} disabled={!partner || (!text.trim() && !mention)} onClick={send} aria-label="傳送">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12 20 4l-6 16-3-7-7-1Z" /></svg>
          </button>
        </div>
      </div>

      {picking && (
        <div className="sheet-backdrop" onClick={() => setPicking(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h2>引用任務</h2>
            {openTasks.length === 0 && recentDone.length === 0 && <p className="muted small">未有任務。</p>}
            {openTasks.length > 0 && <h3 className="group">未完成</h3>}
            <ul className="pick-list">
              {openTasks.map((t) => (
                <li key={t.id}><button className="tap" onClick={() => { setMention(t.id); setPicking(false); inputRef.current?.focus() }}>
                  <TaskCard taskId={t.id} tasks={tasks} household={household} />
                </button></li>
              ))}
            </ul>
            {recentDone.length > 0 && <h3 className="group">最近完成</h3>}
            <ul className="pick-list">
              {recentDone.map((t) => (
                <li key={t.id}><button className="tap" onClick={() => { setMention(t.id); setPicking(false); inputRef.current?.focus() }}>
                  <TaskCard taskId={t.id} tasks={tasks} household={household} />
                </button></li>
              ))}
            </ul>
            <button className="btn ghost" onClick={() => setPicking(false)}>取消</button>
          </div>
        </div>
      )}
    </div>
  )
}
