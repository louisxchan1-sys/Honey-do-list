import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { User } from 'firebase/auth'
import {
  MAX_TEXT, REACTIONS, lastReadByPartner, markChatActive, markChatInactive, reactTo, sendMessage, unsendMessage,
  type ChatRead, type Message,
} from '../lib/chat'
import { describeDue, todayISO } from '../lib/dates'
import type { Match } from '../lib/games'
import { haptic } from '../lib/haptics'
import { notifyChat } from '../lib/push'
import { fire, showToast } from '../lib/toast'
import { useEscape } from '../lib/useEscape'
import type { Household, Task } from '../lib/types'
import { MatchCard } from './MatchCards'

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
const FIVE_MIN = 5 * 60 * 1000
// 不吞入緊貼網址後的中文與常見句尾標點。
const URL_RE = /(https?:\/\/[^\s<>「」『』（）()【】《》，。、；：！？]+)/g
const TRAILING_PUNCT_RE = /[.,;:!?)]+$/

function renderLinkedText(text: string) {
  const parts = text.split(URL_RE)
  if (parts.length === 1) return text
  return parts.map((part, idx) => {
    if (idx % 2 !== 1) return part
    const clean = part.replace(TRAILING_PUNCT_RE, '')
    const tail = part.slice(clean.length)
    return (
      <span key={idx}>
        <a
          className="msg-link"
          href={clean}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
        >
          {clean}
        </a>
        {tail}
      </span>
    )
  })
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
  hasMore?: boolean
  onLoadMore?: () => void
  reads: Record<string, ChatRead>
  matches: Match[] | null
  onOpenMatch: (id: string) => void
  tasks: Task[] | null
  /** 引用任務：由「在聊天室討論」帶過來。 */
  mention: string | null
  setMention: (id: string | null) => void
  onOpenTask: (id: string) => void
}

/** 引用任務：實時顯示任務狀態，按下去打開任務。 */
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

export function Chat({ matches, onOpenMatch, user, household, messages, hasMore, onLoadMore, reads, tasks, mention, setMention, onOpenTask }: Props) {
  const me = user.uid
  const hid = household.id
  const partner = household.members.find((m) => m !== me)
  const partnerName = partner ? household.memberNames[partner] ?? '伴侶' : ''
  const [text, setText] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [confirmUnsend, setConfirmUnsend] = useState(false)
  const [picking, setPicking] = useState(false)
  const [scrolledUp, setScrolledUp] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const stick = useRef(true)

  useEscape(() => setPicking(false), picking)
  useEscape(() => setSelected(null), !picking && selected !== null)

  // 已讀＋「正在聊天室」：正在查看時對方發訊息不另發推送；pagehide 無條件標記離線避免漏推。
  const count = messages?.length ?? 0
  const lastId = messages?.[count - 1]?.id
  useEffect(() => {
    if (!partner) return
    const active = () => document.visibilityState === 'visible'
    const ping = () => { if (active()) markChatActive(hid, me).catch(console.error) }
    const inactive = () => { markChatInactive(hid, me).catch(console.error) }
    const onVis = () => (active() ? ping() : inactive())
    ping()
    const timer = setInterval(ping, 30000)
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', inactive)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pagehide', inactive)
      inactive()
    }
  }, [hid, me, partner])

  useEffect(() => {
    if (partner && lastId && document.visibilityState === 'visible') {
      markChatActive(hid, me).catch(console.error)
    }
  }, [hid, me, partner, lastId])

  // 訊息更新時捲至最新（除非用戶正在向上翻看舊訊息）。
  useLayoutEffect(() => {
    const el = listRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [count, lastId, mention])

  // iOS Safari 舊版不支援 field-sizing: content，以 JS 同步計算多行輸入框高度。
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`
  }, [text])

  // 鍵盤升起時貼底。
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const onResize = () => {
      if (stick.current && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight
    }
    vv.addEventListener('resize', onResize)
    return () => vv.removeEventListener('resize', onResize)
  }, [])

  function scrollToBottom() {
    const el = listRef.current
    if (!el) return
    stick.current = true
    setScrolledUp(false)
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }

  function send() {
    const body = text.trim()
    if ((!body && !mention) || !partner) return
    haptic('tap')
    stick.current = true
    setScrolledUp(false)
    const taskId = mention
    fire(sendMessage(hid, me, body, taskId).then((ref) => notifyChat(hid, ref.id)), '未能傳送訊息，請稍後再試。')
    setText('')
    setMention(null)
    inputRef.current?.focus()
  }

  const keepFocus = (e: { preventDefault: () => void }) => e.preventDefault()

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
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
    fire(reactTo(hid, m.id, me, m.reactions?.[me] === emoji ? null : emoji), '未能更新表情反應。')
    setSelected(null)
  }

  function copyMsg(m: Message) {
    if (!m.text) return
    navigator.clipboard?.writeText(m.text)
      .then(() => showToast('已複製訊息', { tone: 'success' }))
      .catch(() => showToast('未能複製訊息', { tone: 'error' }))
    setSelected(null)
  }

  function unsend(m: Message) {
    if (!confirmUnsend) return setConfirmUnsend(true)
    haptic('tap')
    fire(unsendMessage(hid, m.id), '未能收回訊息。')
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
          {partner && <p className="muted small">與 {partnerName}</p>}
        </div>
      </header>

      <div className="chat-list-wrap">
        <div
          className="chat-list"
          ref={listRef}
          onScroll={(e) => {
            const el = e.currentTarget
            const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120
            stick.current = nearBottom
            setScrolledUp(!nearBottom)
          }}
          onClick={(e) => { if (e.target === e.currentTarget) setSelected(null) }}
        >
          {!partner ? (
            <div className="chat-empty">
              <p className="chat-empty-icon">💬</p>
              <p>等待伴侶加入</p>
              <p className="muted small">將邀請碼交給對方，加入後即可在此聊天。</p>
              <div className="invite-code">{household.inviteCode}</div>
            </div>
          ) : messages === null ? (
            <p role="status" className="muted center loading">載入中…</p>
          ) : messages.length === 0 ? (
            <div className="chat-empty">
              <p className="chat-empty-icon">💬</p>
              <p>向 {partnerName} 說第一句吧</p>
              <p className="muted small">可按左下「＋」引用任務。</p>
            </div>
          ) : (
            <>
              {hasMore && onLoadMore && (
                <div className="chat-load-more">
                  <button type="button" className="link tap" onClick={onLoadMore}>載入較早訊息</button>
                </div>
              )}
              {messages.map((m, i) => {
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
                        <div className="bubble unsent">{mine ? '你' : partnerName}收回了一條訊息</div>
                      ) : (
                        <div
                          className={`bubble ${selected === m.id ? 'selected' : ''}`}
                          role="button"
                          tabIndex={0}
                          onClick={() => select(m)}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(m) } }}
                        >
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
                          {m.text && (
                            <button className="copy-msg tap" onClick={() => copyMsg(m)}>複製</button>
                          )}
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
              })}
            </>
          )}
        </div>
        {scrolledUp && (
          <button type="button" className="chat-jump-bottom tap" onClick={scrollToBottom} aria-label="跳回最新訊息">
            ↓ 最新訊息
          </button>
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
            placeholder={partner ? '輸入訊息' : '等待伴侶加入'} disabled={!partner}
            onChange={(e) => setText(e.target.value)} onKeyDown={onKey}
            onFocus={() => { stick.current = true }} />
          <button className="composer-send tap" onMouseDown={keepFocus} disabled={!partner || (!text.trim() && !mention)} onClick={send} aria-label="傳送">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12 20 4l-6 16-3-7-7-1Z" /></svg>
          </button>
        </div>
      </div>

      {picking && (
        <div className="sheet-backdrop" onClick={() => setPicking(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label="引用任務" onClick={(e) => e.stopPropagation()}>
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
