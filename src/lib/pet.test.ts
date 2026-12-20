import { test } from 'node:test'
import assert from 'node:assert/strict'
import { feed, newPet, petNow } from './pet.ts'

const H = 3600 * 1000
const t0 = Date.UTC(2026, 11, 20)

test('decays linearly from 100 to 0 over 48 hours', () => {
  const p = newPet(t0)
  assert.equal(petNow(p, t0).fullness, 100)
  assert.equal(petNow(p, t0 + 24 * H).fullness, 50)
  assert.equal(petNow(p, t0 + 24 * H).mood, 50)
  assert.equal(petNow(p, t0 + 48 * H).fullness, 0)
  assert.equal(petNow(p, t0 + 100 * H).mood, 0)
})

test('feeding adds +20 / +15, capped at 100, and resets the clock', () => {
  assert.deepEqual([feed(newPet(t0), t0).fullness, feed(newPet(t0), t0).mood], [100, 100])
  const fed = feed(newPet(t0), t0 + 36 * H) // 25 → 45, 25 → 40
  assert.equal(fed.fullness, 45)
  assert.equal(fed.mood, 40)
  assert.equal(fed.lastFedAt, t0 + 36 * H)
})

test('sick when either value reaches 0', () => {
  assert.equal(petNow(newPet(t0), t0 + 47 * H).sick, false)
  assert.equal(petNow(newPet(t0), t0 + 48 * H).sick, true)
  assert.equal(petNow({ ...newPet(t0), mood: 10 }, t0 + 5 * H).sick, true)
})

test('three tasks while sick heal the pet to at least 50', () => {
  let p = newPet(t0)
  const at = t0 + 60 * H
  p = feed(p, at)
  assert.equal(p.sick, true) // 20 / 15 now, but still sick
  assert.equal(petNow(p, at).sick, true)
  assert.equal(petNow(p, at).healLeft, 2)
  p = feed(p, at)
  assert.equal(p.sick, true)
  p = feed(p, at)
  assert.equal(p.sick, false)
  assert.equal(p.healTasks, 0)
  assert.equal(p.fullness, 60)
  assert.equal(p.mood, 50) // 45 → floor 50
  assert.equal(petNow(p, at).sick, false)
})
