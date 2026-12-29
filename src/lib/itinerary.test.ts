import { test } from 'node:test'
import assert from 'node:assert/strict'
import { STALE_MS, isStale, navUrl, reorder, tripDates } from './itinerary.ts'
import type { Stop } from './types.ts'

const stop = (id: string, lat = 22.3, lng = 114.1): Stop => ({ id, placeId: `P${id}`, name: id, lat, lng, cachedAt: 0 })

test('tripDates：包頭包尾、跨月、上限', () => {
  assert.deepEqual(tripDates('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  assert.deepEqual(tripDates('2026-12-20', '2026-12-20'), ['2026-12-20'])
  assert.deepEqual(tripDates('2026-12-21', '2026-12-20'), [])
  assert.equal(tripDates('2026-01-01', '2026-01-30').length, 30)
  assert.deepEqual(tripDates('2026-01-01', '2026-01-31'), [])
})

test('reorder：向下、向上、搵唔到就原樣', () => {
  const l = ['a', 'b', 'c', 'd'].map((id) => stop(id))
  const ids = (x: Stop[]) => x.map((s) => s.id).join('')
  assert.equal(ids(reorder(l, 'a', 'c')), 'bcad')
  assert.equal(ids(reorder(l, 'd', 'b')), 'adbc')
  assert.equal(reorder(l, 'a', 'a'), l)
  assert.equal(reorder(l, 'x', 'a'), l)
  assert.equal(ids(l), 'abcd')
})

test('isStale：30 日界線，壞值當過期', () => {
  const now = 1_000_000_000_000
  assert.equal(isStale(now - STALE_MS + 1, now), false)
  assert.equal(isStale(now - STALE_MS, now), true)
  assert.equal(isStale(Number.NaN, now), true)
})

test('navUrl：冇點、一個點、多個點', () => {
  assert.equal(navUrl([]), null)
  const one = new URL(navUrl([stop('a', 1, 2)])!)
  assert.equal(one.origin + one.pathname, 'https://www.google.com/maps/dir/')
  assert.equal(one.searchParams.get('api'), '1')
  assert.equal(one.searchParams.get('origin'), null)
  assert.equal(one.searchParams.get('destination'), '1,2')
  assert.equal(one.searchParams.get('destination_place_id'), 'Pa')

  const u = new URL(navUrl([stop('a', 1, 2), stop('b', 3, 4), stop('c', 5, 6), stop('d', 7, 8)])!).searchParams
  assert.equal(u.get('origin'), '1,2')
  assert.equal(u.get('origin_place_id'), 'Pa')
  assert.equal(u.get('destination'), '7,8')
  assert.equal(u.get('destination_place_id'), 'Pd')
  assert.equal(u.get('waypoints'), '3,4|5,6')
  assert.equal(u.get('waypoint_place_ids'), 'Pb|Pc')

  const manual = new URL(navUrl([{ id: 'm1', placeId: '', name: '淺草寺', lat: 0, lng: 0, cachedAt: 0 }])!).searchParams
  assert.equal(manual.get('destination'), '淺草寺')
  assert.equal(manual.get('destination_place_id'), null)
})
