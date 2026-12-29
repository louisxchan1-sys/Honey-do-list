// 行事曆嘅純日期邏輯（冇 import，方便用 `node --test` 直接測）。
// 時間一律係香港時間字串：全日 'YYYY-MM-DD'（end 唔包埋嗰日），有時間 'YYYY-MM-DDTHH:mm'。

/** One Google 日曆活動 as /api/calendar returns it. */
export interface CalEvent {
  id: string
  title: string
  allDay: boolean
  start: string
  end: string
  location?: string
  link?: string
  /** 對方嘅私人活動：只見到「忙碌」同時間。 */
  busy?: boolean
}

export type CalStatus = 'ok' | 'none' | 'reauth' | 'error'
export interface PersonCal { status: CalStatus; events: CalEvent[] }

export type Who = 'me' | 'partner'
export type View = Who | 'both'

/** A task as the calendar needs it: who it belongs to, and the date it is due. */
export interface CalTask { id: string; title: string; who: Who | 'both'; date: string }

export type DayItem = ({ kind: 'event'; who: Who } & CalEvent) | ({ kind: 'task' } & CalTask)

const pad = (n: number) => String(n).padStart(2, '0')

export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`
}

export const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']
export const weekday = (iso: string) => WEEKDAYS[new Date(iso + 'T00:00:00Z').getUTCDay()]
export const dateLabel = (iso: string) => `${Number(iso.slice(5, 7))}月${Number(iso.slice(8))}日（${weekday(iso)}）`

/** Is the event on this date? An event ending exactly at 00:00 does not reach that day. */
export function onDate(e: CalEvent, date: string): boolean {
  const first = e.start.slice(0, 10)
  if (e.allDay) return first <= date && date < e.end
  const endDay = e.end.slice(0, 10)
  const last = e.end.endsWith('T00:00') && endDay > first ? addDays(endDay, -1) : endDay
  return first <= date && date <= last
}

/** 「全日」「09:30–12:00」；跨日活動喺頭一日「22:00 起」、中間「全日」、最後一日「至 02:00」。 */
export function timeLabel(e: CalEvent, date: string): string {
  if (e.allDay) return '全日'
  const s = e.start.slice(11), en = e.end.slice(11)
  const startsToday = e.start.startsWith(date), endsToday = e.end.startsWith(date)
  if (startsToday && endsToday) return s === en ? s : `${s}–${en}`
  if (startsToday) return `${s} 起`
  if (endsToday && en !== '00:00') return `至 ${en}`
  return '全日'
}

const sortKey = (e: CalEvent, date: string) => (timeLabel(e, date) === '全日' ? '' : e.start.startsWith(date) ? e.start.slice(11) : '00:00')
/** 全日先，再按開始時間。 */
export const byTime = (date: string) => (a: CalEvent, b: CalEvent) => sortKey(a, date).localeCompare(sortKey(b, date))

export const inView = (who: Who | 'both', v: View) => v === 'both' || who === 'both' || who === v

/** 某一日嘅活動（全日先，再按時間）同任務。過期未做嘅任務併入今日。 */
export function itemsOn(date: string, today: string, view: View, people: Record<Who, PersonCal>, tasks: CalTask[]): DayItem[] {
  const events = (['me', 'partner'] as Who[])
    .filter((w) => inView(w, view))
    .flatMap((who) => people[who].events.filter((e) => onDate(e, date)).map((e) => ({ ...e, kind: 'event' as const, who })))
    .sort(byTime(date))
  const due = tasks
    .filter((t) => inView(t.who, view) && (t.date === date || (date === today && t.date < today)))
    .map((t) => ({ ...t, kind: 'task' as const }))
  return [...events, ...due]
}

/** 誰在這日有安排（月曆上的色點）。提供 today 時，逾期未完成任務一併計入今日。 */
export function whoOn(date: string, view: View, people: Record<Who, PersonCal>, tasks: CalTask[], today?: string): Set<Who | 'both'> {
  const s = new Set<Who | 'both'>()
  for (const w of ['me', 'partner'] as Who[]) if (inView(w, view) && people[w].events.some((e) => onDate(e, date))) s.add(w)
  for (const t of tasks) {
    if (inView(t.who, view) && (t.date === date || (today !== undefined && date === today && t.date < today))) s.add(t.who)
  }
  return s
}

/** 6×7 個日子（星期日開始），蓋住 ym（YYYY-MM）嗰個月。 */
export function monthGrid(ym: string): { iso: string; inMonth: boolean }[] {
  const first = `${ym}-01`
  const start = addDays(first, -new Date(first + 'T00:00:00Z').getUTCDay())
  return Array.from({ length: 42 }, (_, i) => {
    const iso = addDays(start, i)
    return { iso, inMonth: iso.startsWith(ym) }
  })
}

export function shiftMonth(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1 + n, 1))
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}`
}
