// Run: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_CENTS, amountInput, byCategory, formatHKD, monthRange, monthTotal, parseAmount } from './expenses.ts'

test('parseAmount converts dollars to cents', () => {
  assert.equal(parseAmount('12'), 1200)
  assert.equal(parseAmount('12.5'), 1250)
  assert.equal(parseAmount(' 0.05 '), 5)
  assert.equal(parseAmount('999999.99'), MAX_CENTS)
})

test('parseAmount rejects bad input', () => {
  for (const s of ['', '0', '0.00', '-3', '1.234', 'abc', '1,000', '.5', '1.', '1000000']) assert.equal(parseAmount(s), null, s)
})

test('amountInput round-trips', () => {
  for (const c of [1, 5, 1250, 1299, 100000]) assert.equal(parseAmount(amountInput(c)), c)
})

test('formatHKD', () => {
  assert.equal(formatHKD(1200), '$12')
  assert.equal(formatHKD(1250), '$12.50')
  assert.equal(formatHKD(MAX_CENTS), '$999,999.99')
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
