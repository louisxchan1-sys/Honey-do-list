// 全家共用嘅寵物：純邏輯（冇 import，方便用 `node --test` 直接測）。

export type PetId = 'cat_01' | 'tabby_01'
export type Outfit = 'base' | 'a' | 'b'

export interface PetSpecies {
  id: PetId
  label: string
  sickSrc: string
  outfits: Record<Outfit, string>
}

export const DEFAULT_PET_ID: PetId = 'cat_01'
export const DEFAULT_PET_NAME = '寵物'
export const MAX_PET_NAME_LEN = 20

/** 寵物形象註冊表：新增品種時只需加一項。 */
export const PETS: readonly PetSpecies[] = [
  {
    id: 'cat_01',
    label: '銀白英短',
    sickSrc: '/pet/cat_01_sick.webp',
    outfits: {
      base: '/pet/cat_01.webp',
      a: '/pet/cat_01_ths_outfit_17.webp',
      b: '/pet/cat_01_ths_outfit_18.webp',
    },
  },
  {
    id: 'tabby_01',
    label: '棕虎斑唐貓',
    sickSrc: '/pet/tabby_01_sick.webp',
    outfits: {
      base: '/pet/tabby_01.webp',
      a: '/pet/tabby_01_ths_outfit_17.webp',
      b: '/pet/tabby_01_ths_outfit_18.webp',
    },
  },
]

/** Firestore households/{hid}/pet/state 存嘅樣。數值係 lastFedAt 嗰刻嘅值，讀時先扣時間。 */
export interface PetDoc {
  fullness: number
  mood: number
  /** ms since epoch. */
  lastFedAt: number
  outfit: Outfit
  /** 病咗之後完成咗幾多個任務（夠 3 個就好返）。 */
  sick: boolean
  healTasks: number
  /** 寵物形象（舊文件可能未有，預設回落 'cat_01'）。 */
  petId?: PetId
  /** 自訂寵物名（trim 後最多 20 字；空字串或未設時顯示「寵物」）。 */
  name?: string
  /** 上次於寵物頁免費「餵小食」時間（ms since epoch）。 */
  lastSnackAt?: number
  /** 上次於寵物頁免費「摸摸頭」時間（ms since epoch）。 */
  lastPetAt?: number
}

export const OUTFITS: { id: Outfit; name: string; src: string }[] = [
  { id: 'base', name: '原裝', src: PETS[0].outfits.base },
  { id: 'a', name: '聖誕禮賓', src: PETS[0].outfits.a },
  { id: 'b', name: '馴鹿甜品師', src: PETS[0].outfits.b },
]

export function resolvePetSpecies(petId?: string | null): PetSpecies {
  return PETS.find((p) => p.id === petId) ?? PETS[0]
}

export function resolvePetId(petId?: string | null): PetId {
  return resolvePetSpecies(petId).id
}

export function normalizePetName(raw?: string | null): string {
  const trimmed = (raw ?? '').trim()
  return Array.from(trimmed).slice(0, MAX_PET_NAME_LEN).join('')
}

export function petDisplayName(pet?: Pick<PetDoc, 'name'> | null): string {
  return normalizePetName(pet?.name) || DEFAULT_PET_NAME
}

export function petSpriteSrc(pet: Pick<PetDoc, 'petId' | 'outfit'>, sick: boolean): string {
  const sp = resolvePetSpecies(pet.petId)
  return sick ? sp.sickSrc : sp.outfits[pet.outfit] ?? sp.outfits.base
}

export function petOutfits(petId?: string | null): { id: Outfit; name: string; src: string }[] {
  const sp = resolvePetSpecies(petId)
  return OUTFITS.map((o) => ({ id: o.id, name: o.name, src: sp.outfits[o.id] }))
}

export type FeedSource = 'task' | 'shopping' | 'expense' | 'game' | 'snack' | 'pat'

export const DECAY_MS = 5 * 24 * 60 * 60 * 1000 // 100 → 0（5 日 / 120 小時）
export const SNACK_COOLDOWN_MS = 4 * 60 * 60 * 1000 // 餵小食冷卻 4 小時
export const PAT_COOLDOWN_MS = 4 * 60 * 60 * 1000 // 摸摸頭冷卻 4 小時

export const FEED_GAINS: Record<FeedSource, { fullness: number; mood: number }> = {
  task: { fullness: 30, mood: 30 },
  shopping: { fullness: 20, mood: 20 },
  expense: { fullness: 15, mood: 15 },
  game: { fullness: 15, mood: 30 },
  snack: { fullness: 30, mood: 15 },
  pat: { fullness: 0, mood: 30 },
}

const HEAL_TASKS = 3
const HEAL_FLOOR = 50

const clamp = (n: number) => Math.max(0, Math.min(100, n))

function cooldownRemaining(lastAt: number | undefined, cooldownMs: number, now: number): number {
  if (typeof lastAt !== 'number') return 0
  return Math.max(0, cooldownMs - Math.max(0, now - lastAt))
}

export function snackCooldownRemaining(p: Pick<PetDoc, 'lastSnackAt'> | null | undefined, now: number): number {
  return cooldownRemaining(p?.lastSnackAt, SNACK_COOLDOWN_MS, now)
}

export function canFeedSnack(p: Pick<PetDoc, 'lastSnackAt'> | null | undefined, now: number): boolean {
  return snackCooldownRemaining(p, now) === 0
}

export function patCooldownRemaining(p: Pick<PetDoc, 'lastPetAt'> | null | undefined, now: number): number {
  return cooldownRemaining(p?.lastPetAt, PAT_COOLDOWN_MS, now)
}

export function canPatPet(p: Pick<PetDoc, 'lastPetAt'> | null | undefined, now: number): boolean {
  return patCooldownRemaining(p, now) === 0
}

export function formatCooldown(ms: number): string {
  if (ms <= 0) return ''
  const totalMins = Math.ceil(ms / 60_000)
  const hours = Math.floor(totalMins / 60)
  const mins = totalMins % 60
  if (hours > 0 && mins > 0) return `${hours} 小時 ${mins} 分`
  if (hours > 0) return `${hours} 小時`
  return `${mins} 分`
}

export function newPet(now: number): PetDoc {
  return { fullness: 100, mood: 100, lastFedAt: now, outfit: 'base', sick: false, healTasks: 0 }
}

/** 而家嘅數值同係咪病緊。 */
export function petNow(p: PetDoc, now: number) {
  const drop = (Math.max(0, now - p.lastFedAt) / DECAY_MS) * 100
  const fullness = clamp(p.fullness - drop)
  const mood = clamp(p.mood - drop)
  return { fullness, mood, sick: p.sick || fullness === 0 || mood === 0, healLeft: HEAL_TASKS - p.healTasks }
}

/** 餵食或互動；病緊時任何來源皆推進康復進度，累計 3 次好返（數值至少 50）。 */
export function feed(p: PetDoc, now: number, source: FeedSource = 'task'): PetDoc {
  const cur = petNow(p, now)
  const gain = FEED_GAINS[source]
  let fullness = clamp(cur.fullness + gain.fullness)
  let mood = clamp(cur.mood + gain.mood)
  let sick = cur.sick
  let healTasks = sick ? p.healTasks + 1 : 0
  if (sick && healTasks >= HEAL_TASKS) {
    sick = false
    healTasks = 0
    fullness = Math.max(fullness, HEAL_FLOOR)
    mood = Math.max(mood, HEAL_FLOOR)
  }
  return {
    ...p,
    fullness,
    mood,
    lastFedAt: now,
    sick,
    healTasks,
    ...(source === 'snack' ? { lastSnackAt: now } : {}),
    ...(source === 'pat' ? { lastPetAt: now } : {}),
  }
}

/** 冷卻期內安全回傳 null（不加分）。 */
export function tryFeedSnack(p: PetDoc, now: number): PetDoc | null {
  return canFeedSnack(p, now) ? feed(p, now, 'snack') : null
}

/** 冷卻期內安全回傳 null（不加分）。 */
export function tryPatPet(p: PetDoc, now: number): PetDoc | null {
  return canPatPet(p, now) ? feed(p, now, 'pat') : null
}
