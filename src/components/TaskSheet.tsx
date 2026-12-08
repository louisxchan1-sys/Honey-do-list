import { useState, type FormEvent } from 'react'
import type { Household, Size, Task, TaskInput } from '../lib/types'
import { SIZE_LABEL, SIZE_POINTS } from '../lib/points'
import { todayISO } from '../lib/dates'

interface Props {
  household: Household
  myUid: string
  task: Task | null // null = new task
  onSave: (input: TaskInput) => void
  onDelete?: () => void
  onClose: () => void
}

export function TaskSheet({ household, myUid, task, onSave, onDelete, onClose }: Props) {
  const [title, setTitle] = useState(task?.title ?? '')
  const [note, setNote] = useState(task?.note ?? '')
  const [assignee, setAssignee] = useState(task?.assignee ?? myUid)
  const [dueDate, setDueDate] = useState<string>(task?.dueDate ?? '')
  const [size, setSize] = useState<Size>(task?.size ?? 'm')

  const partner = household.members.find((m) => m !== myUid)
  const options: { value: string; label: string }[] = [
    { value: myUid, label: household.memberNames[myUid] ?? '我' },
    ...(partner ? [{ value: partner, label: household.memberNames[partner] ?? '伴侶' }] : []),
    { value: 'both', label: '一齊' },
  ]

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    onSave({ title: title.trim(), note: note.trim(), assignee, size, dueDate: dueDate || null })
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

        <label className="label">大小{task?.done ? '（已完成，分數已鎖定）' : ''}</label>
        <div className="segmented">
          {(['s', 'm', 'l'] as Size[]).map((k) => (
            <button type="button" key={k} className={size === k ? 'on' : ''} onClick={() => setSize(k)}>
              {SIZE_LABEL[k]} <span className="seg-sub">{SIZE_POINTS[k]} 分</span>
            </button>
          ))}
        </div>

        <label className="label">到期日</label>
        <div className="chips">
          {quick.map((q) => (
            <button type="button" key={q.label} className={`chip ${dueDate === q.value ? 'on' : ''}`}
              onClick={() => setDueDate(q.value)}>{q.label}</button>
          ))}
          <button type="button" className={`chip ${dueDate === '' ? 'on' : ''}`} onClick={() => setDueDate('')}>
            不設定
          </button>
        </div>
        <input className="field" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />

        <div className="sheet-actions">
          {onDelete && <button type="button" className="btn danger" onClick={onDelete}>刪除</button>}
          <button type="button" className="btn ghost" onClick={onClose}>取消</button>
          <button className="btn primary" disabled={!title.trim()}>{task ? '儲存' : '加入'}</button>
        </div>
      </form>
    </div>
  )
}
