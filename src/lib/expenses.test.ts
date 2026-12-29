// Run: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_CENTS, donutSegments, amountInput, byCategory, formatHKD, formatHKDFixed, monthRange, monthTotal, parseAmount } from './expenses.ts'

test('parseAmount converts dollars to cents', () => {
  assert.equal(parseAmount('12'), 1200)
  assert.equal(parseAmount('12.5'), 1250)
  assert.equal(parseAmount(' 0.05 '), 5)
  assert.equal(parseAmount('999999.99'), MAX_CENTS)
  assert.equal(parseAmount('1,250'), 125000)
  assert.equal(parseAmount('$1,250.5'), 125050)
  assert.equal(parseAmount('.5'), 50)
})

test('parseAmount rejects bad input', () => {
  for (const s of ['', '0', '0.00', '-3', '1.234', 'abc', '1,,000', '12,34', '1.', '1000000']) assert.equal(parseAmount(s), null, s)
})

test('amountInput round-trips', () => {
  for (const c of [1, 5, 1250, 1299, 100000]) assert.equal(parseAmount(amountInput(c)), c)
})

test('formatHKD and formatHKDFixed', () => {
  assert.equal(formatHKD(1200), '$12')
  assert.equal(formatHKD(1250), '$12.50')
  assert.equal(formatHKD(MAX_CENTS), '$999,999.99')
  assert.equal(formatHKDFixed(4200), '$42.00')
  assert.equal(formatHKDFixed(18850), '$188.50')
})

test('monthTotal and byCategory', () => {
  const list = [
    { amount: 1000, category: 'food' as const },
    { amount: 250, category: 'transport' as const },
    { amount: 500, category: 'food' as const },
  ]
  assert.equal(monthTotal(list), 1750)
  assert.equal(monthTotal([]), 0)
  assert.deepEqual(byCategory(list), [
    { category: 'food', label: '飲食', total: 1500 },
    { category: 'transport', label: '交通', total: 250 },
  ])
})

test('monthRange crosses years', () => {
  assert.deepEqual(monthRange('2026-12'), ['2026-12-01', '2027-01-01'])
  assert.deepEqual(monthRange('2026-02'), ['2026-02-01', '2026-03-01'])
})

test('donutSegments: lengths fill the circle, percents sum to 100', () => {
  const segs = donutSegments([
    { category: 'food', total: 500 }, { category: 'transport', total: 250 }, { category: 'fun', total: 250 },
  ], 100)
  assert.deepEqual(segs.map((s) => [s.category, s.pct, s.length, s.offset]), [
    ['food', 50, 50, 0], ['transport', 25, 25, 50], ['fun', 25, 25, 75],
  ])
})

test('donutSegments: rounding thirds still sums to 100', () => {
  const segs = donutSegments([
    { category: 'food', total: 1 }, { category: 'home', total: 1 }, { category: 'other', total: 1 },
  ], 300)
  assert.equal(segs.reduce((a, s) => a + s.pct, 0), 100)
  assert.deepEqual(segs.map((s) => s.pct).sort(), [33, 33, 34])
  assert.ok(Math.abs(segs.reduce((a, s) => a + s.length, 0) - 300) < 1e-9)
})

test('donutSegments: several categories needing round-up still sum to 100', () => {
  const segs = donutSegments([
    { category: 'home', total: 89900 }, { category: 'daily', total: 23990 }, { category: 'fun', total: 15000 },
    { category: 'food', total: 4580 }, { category: 'transport', total: 1200 },
  ], 1)
  assert.deepEqual(segs.map((s) => s.pct), [67, 18, 11, 3, 1])
})

test('donutSegments: empty month gives no segments', () => {
  assert.deepEqual(donutSegments([], 100), [])
})
