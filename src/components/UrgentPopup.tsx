import { useEffect } from 'react'
import { haptic } from '../lib/haptics'
import { describeDue } from '../lib/dates'
import { useEscape } from '../lib/useEscape'
import type { Household, Task } from '../lib/types'

/**
 * 緊急任務彈窗：對方發佈的緊急任務，在此成員首次開啟時於螢幕中央彈出一次。
 * 關閉後記錄 seenBy，之後不再重複彈出。
 */
export function UrgentPopup({ task, household, onClose }: { task: Task; household: Household; onClose: () => void }) {
  useEffect(() => {
    haptic('alert')
  }, [task.id])

  useEscape(onClose)

  const creator = household.memberNames[task.createdBy] ?? '伴侶'
  const assignee = task.assignee === 'both' ? '一齊' : household.memberNames[task.assignee] ?? '伴侶'
  const due = task.dueDate ? describeDue(task.dueDate).label : ''

  return (
    <div className="urgent-pop" role="alertdialog" aria-modal="true" aria-labelledby="urgent-title" onClick={onClose}>
      <div className="urgent-tape top" aria-hidden="true" />
      <div className="urgent-tape bottom" aria-hidden="true" />
      <div className="urgent-inner" onClick={(e) => e.stopPropagation()}>
        <div className="urgent-siren" aria-hidden="true">🚨</div>
        <p className="urgent-kicker">緊急任務</p>
        <h2 id="urgent-title" className="urgent-name">{task.title}！</h2>
        <p className="urgent-who">由 {creator} 發佈 · 交給 {assignee}{due ? ` · ${due}` : ''}</p>
        {task.note && <p className="urgent-note">{task.note}</p>}
        <button className="urgent-ok" autoFocus onClick={() => { haptic('success'); onClose() }}>收到！</button>
      </div>
    </div>
  )
}
