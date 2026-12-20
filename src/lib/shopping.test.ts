// Run: npm test
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { RECENT_MAX, clearPlan, debounceBatch, splitShopping, type ShopItem } from './shopping.ts'

const t = (n: number) => ({ toMillis: () => n })
const item = (id: string, over: Partial<ShopItem> = {}): ShopItem => ({
  id, name: id, qty: '', category: 'other', done: false, boughtBy: null, boughtAt: null,
  cleared: false, createdBy: 'a', createdAt: t(0), ...over,
})

test('splitShopping groups todo by category order, sinks bought, separates cleared', () => {
  const { groups, todoCount, bought, recent } = splitShopping([
    item('soap', { category: 'household', createdAt: t(1) }),
    item('apple', { category: 'produce', createdAt: t(2) }),
    item('pear', { category: 'produce', createdAt: t(1) }),
    item('milk', { done: true, boughtAt: t(5) }),
    item('eggs', { done: true, boughtAt: t(9) }),
    item('rice', { done: true, cleared: true, boughtAt: t(3) }),
  ])
  assert.deepEqual(groups.map((g) => [g.id, g.items.map((i) => i.id)]), [['produce', ['pear', 'apple']], ['household', ['soap']]])
  assert.equal(todoCount, 3)
  assert.deepEqual(bought.map((i) => i.id), ['eggs', 'milk'])
  assert.deepEqual(recent.map((i) => i.id), ['rice'])
})

test('clearPlan clears bought, drops same-name recent and overflow', () => {
  const old = Array.from({ length: RECENT_MAX }, (_, n) => item(`old${n}`, { done: true, cleared: true, boughtAt: t(n) }))
  const plan = clearPlan([
    ...old,
    item('Milk', { done: true, boughtAt: t(100) }),
    item('milk-old', { name: ' milk ', done: true, cleared: true, boughtAt: t(50) }),
    item('todo'),
  ])
  assert.deepEqual(plan.clear, ['Milk'])
  // 同名舊項 + 最舊一項（old0）讓位，總數保持 RECENT_MAX。
  assert.deepEqual(plan.remove.sort(), ['milk-old', 'old0'])
})

test('debounceBatch merges calls within the wait and restarts the timer', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  const flushed: string[][] = []
  const add = debounceBatch<string>(60_000, (b) => flushed.push(b))
  add('a')
  mock.timers.tick(59_000)
  add('b')
  mock.timers.tick(59_000)
  assert.deepEqual(flushed, [])
  mock.timers.tick(1_000)
  assert.deepEqual(flushed, [['a', 'b']])
  add('c')
  mock.timers.tick(60_000)
  assert.deepEqual(flushed, [['a', 'b'], ['c']])
  mock.timers.reset()
})
