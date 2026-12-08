import type { Repeat } from './types'

// 重複任務：剔完成嗰刻出下一期。規則見 CONTEXT.md「重複 (Repeat)」。

const pad = (n: number) => String(n).padStart(2, '0')
const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parse = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export const WEEKDAY_SHORT = ['日', '一', '二', '三', '四', '五', '六']

/** Whether a date is one of the repeat's days. */
export function matches(repeat: Repeat, iso: string) {
  const d = parse(iso)
  if (repeat.freq === 'daily') return true
  if (repeat.freq === 'weekly') return repeat.days.includes(d.getDay())
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  return d.getDate() === Math.min(repeat.day, lastDay)
}

/** First repeat day strictly after `afterISO`. */
export function nextAfter(repeat: Repeat, afterISO: string): string {
  const d = parse(afterISO)
  for (let i = 0; i < 400; i++) {
    d.setDate(d.getDate() + 1)
    const iso = toISO(d)
    if (matches(repeat, iso)) return iso
  }
  return toISO(d) // unreachable for valid repeats
}

/** First repeat day on or after `fromISO` — the due date of a brand-new repeating job. */
export function firstOnOrAfter(repeat: Repeat, fromISO: string): string {
  return matches(repeat, fromISO) ? fromISO : nextAfter(repeat, fromISO)
}

/**
 * Due date of the job made when one is ticked: the next repeat day after its own due date,
 * or after today if it is ticked late (missed rounds are skipped, not made up).
 */
export function nextDue(repeat: Repeat, dueDate: string | null, today: string): string {
  const from = dueDate && dueDate > today ? dueDate : today
  return nextAfter(repeat, from)
}

/** 「每日」「每星期一、四」「每月 15 號」 */
export function describeRepeat(repeat: Repeat): string {
  if (repeat.freq === 'daily') return '每日'
  if (repeat.freq === 'monthly') return `每月 ${repeat.day} 號`
  const days = [...repeat.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
  if (days.length === 7) return '每日'
  if (days.join() === '1,2,3,4,5') return '逢星期一至五'
  return `每星期${days.map((d) => WEEKDAY_SHORT[d]).join('、')}`
}
