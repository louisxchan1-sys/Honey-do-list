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

const DECAY_MS = 48 * 3600 * 1000 // 100 → 0
const FEED = { fullness: 20, mood: 15 }
const HEAL_TASKS = 3
const HEAL_FLOOR = 50

const clamp = (n: number) => Math.max(0, Math.min(100, n))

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

/** 完成一個任務：餵食；病緊就計康復進度，第 3 個任務好返（數值至少 50）。 */
export function feed(p: PetDoc, now: number): PetDoc {
  const cur = petNow(p, now)
  let fullness = clamp(cur.fullness + FEED.fullness)
  let mood = clamp(cur.mood + FEED.mood)
  let sick = cur.sick
  let healTasks = sick ? p.healTasks + 1 : 0
  if (sick && healTasks >= HEAL_TASKS) {
    sick = false
    healTasks = 0
    fullness = Math.max(fullness, HEAL_FLOOR)
    mood = Math.max(mood, HEAL_FLOOR)
  }
  return { ...p, fullness, mood, lastFedAt: now, sick, healTasks }
}
