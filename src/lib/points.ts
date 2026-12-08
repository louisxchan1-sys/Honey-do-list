import type { Household, PointEntry, Size, Task } from './types'

// Rules agreed with Louis (see CONTEXT.md). api/_lib/points.ts mirrors the overdue part.
export const SIZE_POINTS: Record<Size, number> = { s: 10, m: 20, l: 40 }
export const SIZE_LABEL: Record<Size, string> = { s: '小', m: '中', l: '大' }

export const basePoints = (task: Pick<Task, 'size'>) => SIZE_POINTS[task.size ?? 'm']

/**
 * Who earns what when a job is ticked: the person who ticked it gets the base points,
 * or for a 「一齊」 job each member gets half.
 */
export function completionShares(task: Pick<Task, 'size' | 'assignee'>, members: string[], doneBy: string) {
  const base = basePoints(task)
  if (task.assignee === 'both' && members.length > 1) return members.map((uid) => ({ uid, amount: base / 2 }))
  return [{ uid: doneBy, amount: base }]
}

export const doneEntryId = (taskId: string, uid: string) => `done_${taskId}_${uid}`

export const DEFAULT_TITLES = [
  '家務新手', '洗碗學徒', '收納學徒', '掃地小能手', '家居達人',
  '整理專家', '清潔大師', '家政高手', '家居守護者', '家務宗師',
]

export function titleFor(level: number, household: Pick<Household, 'levelTitles'>) {
  const i = Math.min(level, 10) - 1
  return household.levelTitles?.[i]?.trim() || DEFAULT_TITLES[i]
}

/** Points needed to reach a level: LV2 = 100, LV3 = 300, LV4 = 600… (times scale). */
export const threshold = (level: number, scale = 1) => (100 * scale * level * (level - 1)) / 2

export function levelInfo(points: number, scale = 1) {
  let level = 1
  while (points >= threshold(level + 1, scale)) level++
  const from = threshold(level, scale)
  const to = threshold(level + 1, scale)
  const progress = Math.max(0, Math.min(1, (points - from) / (to - from)))
  return { level, progress, toNext: to - points }
}

/** Monday 00:00 in Hong Kong (UTC+8, no daylight saving), as epoch ms. */
export function hkWeekStart(now = Date.now()) {
  const HK = 8 * 3600_000
  const d = new Date(now + HK)
  const sinceMonday = (d.getUTCDay() + 6) % 7
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - sinceMonday) - HK
}

export interface Scores {
  total: Record<string, number>
  week: Record<string, number>
  household: number
}

export function scores(entries: PointEntry[], members: string[], now = Date.now()): Scores {
  const weekStart = hkWeekStart(now)
  const total: Record<string, number> = Object.fromEntries(members.map((m) => [m, 0]))
  const week: Record<string, number> = { ...total }
  for (const e of entries) {
    if (!(e.uid in total)) continue
    total[e.uid] += e.amount
    if (e.at >= weekStart) week[e.uid] += e.amount
  }
  return { total, week, household: members.reduce((s, m) => s + total[m], 0) }
}
