// Run: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addDays, itemsOn, monthGrid, onDate, shiftMonth, timeLabel, whoOn, type CalEvent, type PersonCal, type Who } from './calendar.ts'

const ev = (start: string, end: string, extra: Partial<CalEvent> = {}): CalEvent =>
  ({ id: start + end, title: 'x', allDay: !start.includes('T'), start, end, ...extra })

test('addDays crosses months and years', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2026-03-01', -1), '2026-02-28')
})

test('all-day end date is exclusive', () => {
  const e = ev('2026-12-24', '2026-12-26')
  assert.deepEqual(['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'].map((d) => onDate(e, d)), [false, true, true, false])
  assert.equal(timeLabel(e, '2026-12-24'), '全日')
})

test('timed events: same day, overnight, and ending at midnight', () => {
  const same = ev('2026-12-13T09:30', '2026-12-13T12:00')
  assert.equal(timeLabel(same, '2026-12-13'), '09:30–12:00')

  const overnight = ev('2026-12-13T22:00', '2026-12-15T02:00')
  assert.deepEqual(['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16'].map((d) => onDate(overnight, d)), [true, true, true, false])
  assert.deepEqual(['2026-12-13', '2026-12-14', '2026-12-15'].map((d) => timeLabel(overnight, d)), ['22:00 起', '全日', '至 02:00'])

  const toMidnight = ev('2026-12-13T20:00', '2026-12-14T00:00')
  assert.equal(onDate(toMidnight, '2026-12-14'), false)
})

test('itemsOn: all-day first, then by time; view filter; overdue tasks fold into today', () => {
  const people: Record<Who, PersonCal> = {
    me: { status: 'ok', events: [ev('2026-12-13T19:00', '2026-12-13T21:00', { title: 'dinner' }), ev('2026-12-13T09:30', '2026-12-13T12:00', { title: 'school' })] },
    partner: { status: 'ok', events: [ev('2026-12-13', '2026-12-14', { title: 'birthday' })] },
  }
  const tasks = [
    { id: 't1', title: 'bill', who: 'me' as const, date: '2026-12-12' },
    { id: 't2', title: 'clean', who: 'both' as const, date: '2026-12-13' },
    { id: 't3', title: 'cat food', who: 'partner' as const, date: '2026-12-13' },
  ]
  const titles = (v: 'me' | 'partner' | 'both', d = '2026-12-13') => itemsOn(d, '2026-12-13', v, people, tasks).map((i) => i.title)
  assert.deepEqual(titles('both'), ['birthday', 'school', 'dinner', 'bill', 'clean', 'cat food'])
  assert.deepEqual(titles('me'), ['school', 'dinner', 'bill', 'clean'])
  assert.deepEqual(titles('partner'), ['birthday', 'clean', 'cat food'])
  assert.deepEqual(titles('me', '2026-12-12'), ['bill'])
  assert.deepEqual([...whoOn('2026-12-13', 'both', people, tasks)].sort(), ['both', 'me', 'partner'])
  const overdueOnly = [{ id: 't1', title: 'bill', who: 'me' as const, date: '2026-12-10' }]
  const noEvents: Record<Who, PersonCal> = { me: { status: 'ok', events: [] }, partner: { status: 'ok', events: [] } }
  assert.deepEqual([...whoOn('2026-12-13', 'both', noEvents, overdueOnly, '2026-12-13')], ['me'])
})

test('monthGrid starts on Sunday and covers 6 weeks', () => {
  const g = monthGrid('2026-12')
  assert.equal(g.length, 42)
  assert.equal(g[0].iso, '2026-11-29')
  assert.equal(g.find((d) => d.inMonth)?.iso, '2026-12-01')
  assert.equal(shiftMonth('2026-12', 1), '2027-01')
  assert.equal(shiftMonth('2026-01', -1), '2025-12')
})
