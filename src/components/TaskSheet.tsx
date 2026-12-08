import { useState, type FormEvent } from 'react'
import type { Household, Repeat, Task, TaskInput } from '../lib/types'
import { haptic } from '../lib/haptics'
import { todayISO } from '../lib/dates'
import { firstOnOrAfter, WEEKDAY_SHORT } from '../lib/repeat'

type Freq = 'none' | Repeat['freq']
const FREQS: { value: Freq; label: string }[] = [
  { value: 'none', label: '不重複' },
  { value: 'daily', label: '每日' },
  { value: 'weekly', label: '每星期' },
  { value: 'monthly', label: '每月' },
]
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]
const weekdayOf = (iso: string) => new Date(iso + 'T00:00:00').getDay()
const dayOf = (iso: string) => Number(iso.slice(8, 10))

interface Props {
  household: Household
  myUid: string
  task: Task | null // null = new task
  onSave: (input: TaskInput) => void
  onDelete?: () => void
  /** 「喺聊天室講」：引用呢個任務去聊天室。 */
  onMention?: () => void
  onClose: () => void
}

export function TaskSheet({ household, myUid, task, onSave, onDelete, onMention, onClose }: Props) {
  const [title, setTitle] = useState(task?.title ?? '')
  const [note, setNote] = useState(task?.note ?? '')
  const [assignee, setAssignee] = useState(task?.assignee ?? myUid)
  const [dueDate, setDueDate] = useState<string>(task?.dueDate ?? '')
  const [urgent, setUrgent] = useState(task?.urgent ?? false)
  const [repeat, setRepeat] = useState<Repeat | null>(task?.repeat ?? null)

  /** Changing the rule moves the due date to its first day from today. */
  function changeRepeat(r: Repeat | null) {
    setRepeat(r)
    if (r) setDueDate(firstOnOrAfter(r, todayISO()))
  }
  function pickFreq(f: Freq) {
    const base = dueDate || todayISO()
    changeRepeat(
      f === 'none' ? null
      : f === 'daily' ? { freq: 'daily' }
      : f === 'weekly' ? { freq: 'weekly', days: repeat?.freq === 'weekly' ? repeat.days : [weekdayOf(base)] }
      : { freq: 'monthly', day: dayOf(base) },
    )
  }
  function toggleDay(d: number) {
    if (repeat?.freq !== 'weekly') return
    const days = repeat.days.includes(d) ? repeat.days.filter((x) => x !== d) : [...repeat.days, d]
    if (days.length) changeRepeat({ freq: 'weekly', days })
  }
  function pickDate(iso: string) {
    setDueDate(iso)
    if (!iso) setRepeat(null) // a repeating job needs a due date
    else if (repeat?.freq === 'monthly') setRepeat({ freq: 'monthly', day: dayOf(iso) })
  }

  const partner = household.members.find((m) => m !== myUid)
  const options: { value: string; label: string }[] = [
    { value: myUid, label: household.memberNames[myUid] ?? '我' },
    ...(partner ? [{ value: partner, label: household.memberNames[partner] ?? '伴侶' }] : []),
    { value: 'both', label: '一齊' },
  ]

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    const due = dueDate || (repeat ? firstOnOrAfter(repeat, todayISO()) : null)
    onSave({ title: title.trim(), note: note.trim(), assignee, urgent, dueDate: due, repeat })
  }

  const quick = [
    { label: '今日', value: todayISO() },
    { label: '明日', value: todayISO(1) },
    { label: '一星期後', value: todayISO(7) },
  ]

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form className="sheet" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="sheet-handle" />
        <h2>{task ? '修改事項' : '新增事項'}</h2>

        <input className="field big" placeholder="要做甚麼？" value={title} autoFocus={!task}
          onChange={(e) => setTitle(e.target.value)} maxLength={120} />
        <textarea className="field" placeholder="備註（可留空）" rows={2} value={note}
          onChange={(e) => setNote(e.target.value)} maxLength={500} />

        <label className="label">交給誰</label>
        <div className="segmented">
          {options.map((o) => (
            <button type="button" key={o.value} className={assignee === o.value ? 'on' : ''}
              onClick={() => setAssignee(o.value)}>{o.label}</button>
          ))}
        </div>

        <button type="button" className={`urgent-toggle ${urgent ? 'on' : ''}`} aria-pressed={urgent}
          onClick={() => { haptic(urgent ? 'tap' : 'alert'); setUrgent(!urgent) }}>
          <span className="urgent-icon">🚨</span>
          <span className="urgent-text"><b>緊急任務</b><small>對方下次打開 app 會即刻彈出提示</small></span>
          <span className="switch" />
        </button>

        <label className="label">到期日</label>
        <div className="chips">
          {quick.map((q) => (
            <button type="button" key={q.label} className={`chip ${dueDate === q.value ? 'on' : ''}`}
              onClick={() => pickDate(q.value)}>{q.label}</button>
          ))}
          <button type="button" className={`chip ${dueDate === '' ? 'on' : ''}`} onClick={() => pickDate('')}>
            不設定
          </button>
        </div>
        <input className="field" type="date" value={dueDate} onChange={(e) => pickDate(e.target.value)} />

        <label className="label">重複</label>
        <div className="segmented">
          {FREQS.map((f) => (
            <button type="button" key={f.value} className={(repeat?.freq ?? 'none') === f.value ? 'on' : ''}
              onClick={() => pickFreq(f.value)}>{f.label}</button>
          ))}
        </div>
        {repeat?.freq === 'weekly' && (
          <div className="chips weekdays">
            {WEEK_ORDER.map((d) => (
              <button type="button" key={d} className={`chip ${repeat.days.includes(d) ? 'on' : ''}`}
                onClick={() => toggleDay(d)} aria-label={`星期${WEEKDAY_SHORT[d]}`}>{WEEKDAY_SHORT[d]}</button>
            ))}
          </div>
        )}
        {repeat && (
          <p className="muted small repeat-hint">
            {repeat.freq === 'monthly' ? `每月 ${repeat.day} 號（跟到期日）。` : ''}
            剔完成就自動出下一期；刪除或改做「不重複」就停。
          </p>
        )}

        {onMention && (
          <button type="button" className="btn ghost mention-btn" onClick={onMention}>💬 喺聊天室講</button>
        )}

        <div className="sheet-actions">
          {onDelete && <button type="button" className="btn danger" onClick={onDelete}>刪除</button>}
          <button type="button" className="btn ghost" onClick={onClose}>取消</button>
          <button className="btn primary" disabled={!title.trim()}>{task ? '儲存' : '加入'}</button>
        </div>
      </form>
    </div>
  )
}
