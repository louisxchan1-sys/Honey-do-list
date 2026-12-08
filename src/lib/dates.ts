const pad = (n: number) => String(n).padStart(2, '0')

export function todayISO(offsetDays = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

export type DueTone = 'overdue' | 'today' | 'soon' | 'later'

/** Human label for a due date, e.g. 「今日」「明日」「12月10日（四）」. */
export function describeDue(iso: string): { label: string; tone: DueTone } {
  const today = todayISO()
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  const t = new Date(today + 'T00:00:00')
  const diff = Math.round((date.getTime() - t.getTime()) / 86400000)
  if (diff < 0) return { label: diff === -1 ? '昨日到期' : `過期 ${-diff} 日`, tone: 'overdue' }
  if (diff === 0) return { label: '今日', tone: 'today' }
  if (diff === 1) return { label: '明日', tone: 'soon' }
  const label = `${m}月${d}日（${WEEKDAYS[date.getDay()]}）`
  return { label, tone: diff <= 3 ? 'soon' : 'later' }
}
