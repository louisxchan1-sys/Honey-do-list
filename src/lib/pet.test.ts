import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_PET_ID,
  DEFAULT_PET_NAME,
  MAX_PET_NAME_LEN,
  feed,
  newPet,
  normalizePetName,
  petDisplayName,
  petNow,
  petOutfits,
  petSpriteSrc,
  resolvePetId,
  resolvePetSpecies,
} from './pet.ts'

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

test('pet species resolves with safe fallback and returns matched sprites', () => {
  assert.equal(resolvePetId(undefined), DEFAULT_PET_ID)
  assert.equal(resolvePetId(null), DEFAULT_PET_ID)
  assert.equal(resolvePetId('unknown_cat'), DEFAULT_PET_ID)
  assert.equal(resolvePetId('tabby_01'), 'tabby_01')
  assert.equal(resolvePetSpecies('tabby_01').label, '棕虎斑唐貓')

  assert.equal(petSpriteSrc({ petId: undefined, outfit: 'base' }, false), '/pet/cat_01.webp')
  assert.equal(petSpriteSrc({ petId: 'tabby_01', outfit: 'base' }, false), '/pet/tabby_01.webp')
  assert.equal(petSpriteSrc({ petId: 'tabby_01', outfit: 'a' }, false), '/pet/tabby_01_ths_outfit_17.webp')
  assert.equal(petSpriteSrc({ petId: 'tabby_01', outfit: 'b' }, false), '/pet/tabby_01_ths_outfit_18.webp')
  assert.equal(petSpriteSrc({ petId: 'tabby_01', outfit: 'a' }, true), '/pet/tabby_01_sick.webp')
  assert.equal(petSpriteSrc({ petId: 'cat_01', outfit: 'b' }, true), '/pet/cat_01_sick.webp')

  const tabbyOutfits = petOutfits('tabby_01')
  assert.deepEqual(tabbyOutfits.map((o) => o.src), [
    '/pet/tabby_01.webp',
    '/pet/tabby_01_ths_outfit_17.webp',
    '/pet/tabby_01_ths_outfit_18.webp',
  ])
})

test('pet name normalizes whitespace, limits length, and falls back to default', () => {
  assert.equal(normalizePetName(undefined), '')
  assert.equal(normalizePetName('   '), '')
  assert.equal(normalizePetName('  花花  '), '花花')
  assert.equal(normalizePetName('a'.repeat(25)).length, MAX_PET_NAME_LEN)
  assert.equal(Array.from(normalizePetName('🐱'.repeat(25))).length, MAX_PET_NAME_LEN)

  assert.equal(petDisplayName(null), DEFAULT_PET_NAME)
  assert.equal(petDisplayName({ name: '' }), DEFAULT_PET_NAME)
  assert.equal(petDisplayName({ name: '   ' }), DEFAULT_PET_NAME)
  assert.equal(petDisplayName({ name: '  阿橘  ' }), '阿橘')
})

test('feeding preserves petId and custom name across normal and healing ticks', () => {
  let p = { ...newPet(t0), petId: 'tabby_01' as const, name: '阿虎' }
  p = feed(p, t0 + 12 * H)
  assert.equal(p.petId, 'tabby_01')
  assert.equal(p.name, '阿虎')

  const at = t0 + 80 * H
  p = feed(p, at)
  p = feed(p, at)
  p = feed(p, at)
  assert.equal(p.sick, false)
  assert.equal(p.petId, 'tabby_01')
  assert.equal(p.name, '阿虎')
})
