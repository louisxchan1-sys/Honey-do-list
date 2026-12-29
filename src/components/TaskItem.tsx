import type { Household, Task } from '../lib/types'
import { describeDue } from '../lib/dates'
import { describeRepeat } from '../lib/repeat'

interface Props {
  task: Task
  household: Household
  myUid: string
  popping?: boolean
  onToggle: () => void
  onOpen: () => void
}

function assigneeInfo(assignee: string, household: Household, myUid: string) {
  if (assignee === 'both') return { label: '一齊', tone: 'both' }
  return {
    label: household.memberNames[assignee] ?? '伴侶',
    tone: assignee === myUid ? 'me' : 'partner',
  }
}

export function TaskItem({ task, household, myUid, popping, onToggle, onOpen }: Props) {
  const who = assigneeInfo(task.assignee, household, myUid)
  const due = task.dueDate ? describeDue(task.dueDate) : null

  return (
    <li className={`task ${task.done ? 'done' : ''} ${popping ? 'popping' : ''} ${task.urgent && !task.done ? 'urgent' : ''}`}>
      <button className="check" disabled={popping} onClick={onToggle} aria-label={task.done ? '標示為未完成' : '標示為完成'}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 12.5 4 4 8-9" /></svg>
      </button>
      <button className="task-body tap" onClick={onOpen}>
        <span className="task-title">{task.title}</span>
        {task.note && <span className="task-note">{task.note}</span>}
        <span className="task-meta">
          <span className={`pill ${who.tone}`}>{who.label}</span>
          {task.urgent && !task.done && <span className="flag">緊急</span>}
          {due && !task.done && <span className={`due ${due.tone}`}>{due.label}</span>}
          {task.repeat && !task.done && <span className="repeat">🔁 {describeRepeat(task.repeat)}</span>}
          {task.done && task.doneBy && (
            <span className="due later">{household.memberNames[task.doneBy] ?? ''} 完成</span>
          )}
        </span>
      </button>
    </li>
  )
}
