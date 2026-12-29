// 行程嘅純邏輯（只 import 純檔案，方便用 `node --test` 直接測）。
import { addDays } from './calendar.ts'
import type { Stop } from './types.ts'

export const MAX_TRIP_DAYS = 30
/** Google Places 條款：name／lat／lng 只係快取，超過 30 日要用 placeId 刷新。 */
export const STALE_MS = 30 * 24 * 60 * 60 * 1000

/** 旅程每一日（YYYY-MM-DD），包頭包尾；日子唔啱或者超過上限就回傳空陣列。 */
export function tripDates(start: string, end: string): string[] {
  const out: string[] = []
  for (let d = start; d <= end && out.length <= MAX_TRIP_DAYS; d = addDays(d, 1)) out.push(d)
  return out.length > MAX_TRIP_DAYS ? [] : out
}

/** 拖拉排序：將 activeId 搬去 overId 嘅位置。 */
export function reorder<T extends { id: string }>(list: T[], activeId: string, overId: string): T[] {
  const from = list.findIndex((s) => s.id === activeId)
  const to = list.findIndex((s) => s.id === overId)
  if (from < 0 || to < 0 || from === to) return list
  const next = list.slice()
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

export const isStale = (cachedAt: number, now = Date.now()) => !(now - cachedAt < STALE_MS)

const loc = (s: Stop) => (s.placeId ? `${s.lat},${s.lng}` : s.name)

/** 「開 Google Maps 導航」連結：第一個點係起點，最後一個係終點，中間係途經點。冇點就 null。 */
export function navUrl(stops: Stop[]): string | null {
  if (stops.length === 0) return null
  const last = stops[stops.length - 1]
  const p = new URLSearchParams({ api: '1' })
  if (stops.length > 1) {
    p.set('origin', loc(stops[0]))
    if (stops[0].placeId) p.set('origin_place_id', stops[0].placeId)
  }
  p.set('destination', loc(last))
  if (last.placeId) p.set('destination_place_id', last.placeId)
  const mid = stops.slice(1, -1)
  if (mid.length) {
    p.set('waypoints', mid.map(loc).join('|'))
    if (mid.every((s) => s.placeId)) p.set('waypoint_place_ids', mid.map((s) => s.placeId).join('|'))
  }
  return `https://www.google.com/maps/dir/?${p}`
}
