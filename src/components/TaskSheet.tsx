import { useState, type FormEvent } from 'react'
import type { Household, Repeat, Task, TaskInput } from '../lib/types'
import { haptic } from '../lib/haptics'
import { todayISO } from '../lib/dates'
import { firstOnOrAfter, WEEKDAY_SHORT } from '../lib/repeat'
import { useEscape } from '../lib/useEscape'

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
  initialDueDate?: string | null
  onSave: (input: TaskInput) => void
  onDelete?: () => void
  /** 「在聊天室討論」：引用此任務前往聊天室。 */
  onMention?: () => void
  onClose: () => void
}

export function TaskSheet({ household, myUid, task, initialDueDate, onSave, onDelete, onMention, onClose }: Props) {
  const [title, setTitle] = useState(task?.title ?? '')
  const [note, setNote] = useState(task?.note ?? '')
  const [assignee, setAssignee] = useState(task?.assignee ?? myUid)
  const [dueDate, setDueDate] = useState<string>(task?.dueDate ?? initialDueDate ?? '')
  const [urgent, setUrgent] = useState(task?.urgent ?? false)
  const [repeat, setRepeat] = useState<Repeat | null>(task?.repeat ?? null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [dateHint, setDateHint] = useState('')

  useEscape(onClose)

  /** 切換重複規則時，如尚未設到期日才自動填入首個重複日，避免覆蓋用戶已選日期。 */
  function changeRepeat(r: Repeat | null, forceDate = false) {
    setRepeat(r)
    setDateHint('')
    if (r && (forceDate || !dueDate)) {
      setDueDate(firstOnOrAfter(r, todayISO()))
    }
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
    if (days.length) changeRepeat({ freq: 'weekly', days }, true)
  }
  function pickDate(iso: string) {
    setDueDate(iso)
    if (!iso && repeat) {
      setRepeat(null)
      setDateHint('已清除到期日，重複設定亦已改為「不重複」。')
    } else {
      setDateHint('')
      if (iso && repeat?.freq === 'monthly') setRepeat({ freq: 'monthly', day: dayOf(iso) })
    }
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
      <form className="sheet" role="dialog" aria-modal="true" aria-label={task ? '修改任務' : '新增任務'} onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="sheet-handle" />
        <h2>{task ? '修改任務' : '新增任務'}</h2>

        <input className="field big" placeholder="要做甚麼任務？" value={title} autoFocus={!task}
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
          <span className="urgent-text"><b>緊急任務</b><small>對方下次開啟 App 時立即全屏提示</small></span>
          <span className="switch" />
        </button>

        <label className="label" htmlFor="task-due-date">到期日</label>
        <div className="chips">
          {quick.map((q) => (
            <button type="button" key={q.label} className={`chip ${dueDate === q.value ? 'on' : ''}`}
              onClick={() => pickDate(q.value)}>{q.label}</button>
          ))}
          <button type="button" className={`chip ${dueDate === '' ? 'on' : ''}`} onClick={() => pickDate('')}>
            不設定
          </button>
        </div>
        <input id="task-due-date" className="field" type="date" value={dueDate} onChange={(e) => pickDate(e.target.value)} />
        {dateHint && <p className="muted small">{dateHint}</p>}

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
            {repeat.freq === 'monthly' ? `每月 ${repeat.day} 日（依到期日）。` : ''}
            勾選完成會自動建立下一期；刪除或改回「不重複」即停止。
          </p>
        )}

        {onMention && (
          <button type="button" className="btn ghost mention-btn" onClick={onMention}>💬 在聊天室討論</button>
        )}

        {confirmDelete ? (
          <div className="confirm">
            <p>確定刪除此任務？</p>
            <div className="sheet-actions">
              <button type="button" className="btn ghost" onClick={() => setConfirmDelete(false)}>取消</button>
              <button type="button" className="btn danger" onClick={onDelete}>確認刪除</button>
            </div>
          </div>
        ) : (
          <div className="sheet-actions">
            {onDelete && <button type="button" className="btn danger" onClick={() => setConfirmDelete(true)}>刪除</button>}
            <button type="button" className="btn ghost" onClick={onClose}>取消</button>
            <button className="btn primary" disabled={!title.trim()}>{task ? '儲存' : '加入'}</button>
          </div>
        )}
      </form>
    </div>
  )
}
