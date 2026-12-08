import { useEffect } from 'react'
import { haptic } from '../lib/haptics'
import { describeDue } from '../lib/dates'
import type { Household, Task } from '../lib/types'

/**
 * 緊急任務彈窗：對方發佈嘅緊急任務，喺呢個人第一次見到時喺螢幕中央彈出一次。
 * 關閉後記錄 seenBy，之後唔會再彈。
 */
export function UrgentPopup({ task, household, onClose }: { task: Task; household: Household; onClose: () => void }) {
  useEffect(() => {
    haptic('alert')
  }, [task.id])

  const who = household.memberNames[task.createdBy] ?? '伴侶'
  const due = task.dueDate ? describeDue(task.dueDate).label : ''

  return (
    <div className="urgent-pop" role="alertdialog" aria-labelledby="urgent-title" onClick={onClose}>
      <div className="urgent-tape top" aria-hidden="true" />
      <div className="urgent-tape bottom" aria-hidden="true" />
      <div className="urgent-inner" onClick={(e) => e.stopPropagation()}>
        <div className="urgent-siren" aria-hidden="true">🚨</div>
        <p className="urgent-kicker">緊急任務：</p>
        <h2 id="urgent-title" className="urgent-name">{task.title}！！！！！</h2>
        <p className="urgent-who">{who}{due ? ` · ${due}` : ''}</p>
        {task.note && <p className="urgent-note">{task.note}</p>}
        <button className="urgent-ok" autoFocus onClick={() => { haptic('success'); onClose() }}>收到！</button>
      </div>
    </div>
  )
}
