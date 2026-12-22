import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DECAY_MS,
  DEFAULT_PET_ID,
  DEFAULT_PET_NAME,
  FEED_GAINS,
  MAX_PET_NAME_LEN,
  PAT_COOLDOWN_MS,
  SNACK_COOLDOWN_MS,
  canFeedSnack,
  canPatPet,
  feed,
  formatCooldown,
  newPet,
  normalizePetName,
  patCooldownRemaining,
  petDisplayName,
  petNow,
  petOutfits,
  petSpriteSrc,
  resolvePetId,
  resolvePetSpecies,
  snackCooldownRemaining,
  tryFeedSnack,
  tryPatPet,
  type FeedSource,
} from './pet.ts'

const H = 3600 * 1000
const M = 60 * 1000
const t0 = Date.UTC(2026, 11, 20)

test('decays linearly from 100 to 0 over 5 days (120 hours) for both fullness and mood', () => {
  assert.equal(DECAY_MS, 120 * H)
  const p = newPet(t0)
  assert.equal(petNow(p, t0).fullness, 100)
  assert.equal(petNow(p, t0).mood, 100)
  assert.equal(petNow(p, t0 + 24 * H).fullness, 80)
  assert.equal(petNow(p, t0 + 24 * H).mood, 80)
  assert.equal(petNow(p, t0 + 60 * H).fullness, 50)
  assert.equal(petNow(p, t0 + 60 * H).mood, 50)
  assert.equal(petNow(p, t0 + 120 * H).fullness, 0)
  assert.equal(petNow(p, t0 + 120 * H).mood, 0)
  assert.equal(petNow(p, t0 + 200 * H).mood, 0)
})

test('all feed sources apply expected gains, default to task, cap at 100, and update lastFedAt', () => {
  assert.deepEqual([feed(newPet(t0), t0).fullness, feed(newPet(t0), t0).mood], [100, 100])

  const at = t0 + 96 * H // 20 fullness, 20 mood
  const cases: [FeedSource | undefined, number, number][] = [
    [undefined, 50, 50], // default = task (+30 / +30)
    ['task', 50, 50],
    ['shopping', 40, 40],
    ['expense', 35, 35],
    ['game', 35, 50],
    ['snack', 50, 35],
    ['pat', 20, 50],
  ]

  for (const [source, expectedFullness, expectedMood] of cases) {
    const fed = source ? feed(newPet(t0), at, source) : feed(newPet(t0), at)
    assert.equal(fed.fullness, expectedFullness, `source=${source ?? 'default'} fullness`)
    assert.equal(fed.mood, expectedMood, `source=${source ?? 'default'} mood`)
    assert.equal(fed.lastFedAt, at)
  }

  // Verify cap at 100 for high-mood sources
  const nearFull = feed(newPet(t0), t0 + 12 * H, 'game') // 90 → 100, 90 → 100
  assert.deepEqual([nearFull.fullness, nearFull.mood], [100, 100])
  assert.deepEqual(FEED_GAINS.pat, { fullness: 0, mood: 30 })
})

test('sick when either value reaches 0 (120 hours from full)', () => {
  assert.equal(petNow(newPet(t0), t0 + 119 * H).sick, false)
  assert.equal(petNow(newPet(t0), t0 + 120 * H).sick, true)
  assert.equal(petNow({ ...newPet(t0), mood: 10 }, t0 + 12 * H).sick, true)
})

test('snack and pat have independent 4-hour cooldowns and try* helpers ignore calls on cooldown', () => {
  assert.equal(SNACK_COOLDOWN_MS, 4 * H)
  assert.equal(PAT_COOLDOWN_MS, 4 * H)

  const base = newPet(t0)
  assert.equal(canFeedSnack(base, t0), true)
  assert.equal(snackCooldownRemaining(base, t0), 0)
  assert.equal(canPatPet(base, t0), true)
  assert.equal(patCooldownRemaining(base, t0), 0)

  const at = t0 + 60 * H // 50 / 50
  const afterSnack = tryFeedSnack(base, at)
  assert.ok(afterSnack)
  assert.equal(afterSnack.fullness, 80)
  assert.equal(afterSnack.mood, 65)
  assert.equal(afterSnack.lastSnackAt, at)
  assert.equal(afterSnack.lastPetAt, undefined)

  // Snack is on 4h cooldown, while pat remains immediately available
  assert.equal(canFeedSnack(afterSnack, at + 15 * M), false)
  assert.equal(snackCooldownRemaining(afterSnack, at + 15 * M), 3 * H + 45 * M)
  assert.equal(tryFeedSnack(afterSnack, at + 15 * M), null)
  assert.equal(canPatPet(afterSnack, at + 15 * M), true)

  // Pat succeeds independently without overwriting lastSnackAt
  const afterPat = tryPatPet(afterSnack, at + 15 * M)
  assert.ok(afterPat)
  assert.equal(afterPat.lastSnackAt, at)
  assert.equal(afterPat.lastPetAt, at + 15 * M)
  assert.equal(canPatPet(afterPat, at + 30 * M), false)
  assert.equal(patCooldownRemaining(afterPat, at + 30 * M), 3 * H + 45 * M)
  assert.equal(tryPatPet(afterPat, at + 30 * M), null)

  // Snack unlocks at exactly 4h after snack, while pat is still cooling down for 15m
  assert.equal(canFeedSnack(afterPat, at + 4 * H), true)
  assert.equal(canPatPet(afterPat, at + 4 * H), false)
  assert.equal(patCooldownRemaining(afterPat, at + 4 * H), 15 * M)

  // Pat unlocks at 4h after pat
  assert.equal(canPatPet(afterPat, at + 4 * H + 15 * M), true)
  assert.ok(tryPatPet(afterPat, at + 4 * H + 15 * M))

  // Clock skew (now < lastSnackAt) safely stays on full cooldown
  assert.equal(canFeedSnack(afterSnack, at - 60_000), false)
  assert.equal(snackCooldownRemaining(afterSnack, at - 60_000), 4 * H)

  // Cooldown formatter
  assert.equal(formatCooldown(0), '')
  assert.equal(formatCooldown(30_000), '1 分')
  assert.equal(formatCooldown(42 * M), '42 分')
  assert.equal(formatCooldown(4 * H), '4 小時')
  assert.equal(formatCooldown(3 * H + 45 * M), '3 小時 45 分')
})

test('three actions from any source (including snack and pat) heal a sick pet to at least 50', () => {
  let p = newPet(t0)
  const at = t0 + 130 * H
  p = feed(p, at, 'snack')
  assert.equal(p.sick, true) // 30 / 15 now, still sick
  assert.equal(petNow(p, at).sick, true)
  assert.equal(petNow(p, at).healLeft, 2)
  p = feed(p, at, 'pat')
  assert.equal(p.sick, true) // 30 / 45 now, still sick
  assert.equal(petNow(p, at).healLeft, 1)
  p = feed(p, at, 'expense')
  assert.equal(p.sick, false)
  assert.equal(p.healTasks, 0)
  assert.equal(p.fullness, 50) // 45 → floor 50
  assert.equal(p.mood, 60)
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

test('feeding and patting preserve petId, outfit, custom name, and cooldown timestamps', () => {
  let p = { ...newPet(t0), petId: 'tabby_01' as const, name: '阿虎', outfit: 'a' as const }
  p = feed(p, t0 + 12 * H, 'snack')
  assert.equal(p.petId, 'tabby_01')
  assert.equal(p.name, '阿虎')
  assert.equal(p.outfit, 'a')
  assert.equal(p.lastSnackAt, t0 + 12 * H)

  p = feed(p, t0 + 13 * H, 'pat')
  assert.equal(p.lastSnackAt, t0 + 12 * H)
  assert.equal(p.lastPetAt, t0 + 13 * H)

  const at = t0 + 140 * H
  p = feed(p, at, 'shopping')
  p = feed(p, at, 'game')
  p = feed(p, at, 'task')
  assert.equal(p.sick, false)
  assert.equal(p.petId, 'tabby_01')
  assert.equal(p.name, '阿虎')
  assert.equal(p.outfit, 'a')
  assert.equal(p.lastSnackAt, t0 + 12 * H)
  assert.equal(p.lastPetAt, t0 + 13 * H)
})
