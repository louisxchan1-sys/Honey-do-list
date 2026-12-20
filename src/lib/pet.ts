// 全家共用嘅寵物：純邏輯（冇 import，方便用 `node --test` 直接測）。

export type Outfit = 'base' | 'a' | 'b'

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
}

export const OUTFITS: { id: Outfit; name: string; src: string }[] = [
  { id: 'base', name: '原裝', src: '/pet/cat_01.webp' },
  { id: 'a', name: '聖誕禮賓', src: '/pet/cat_01_ths_outfit_17.webp' },
  { id: 'b', name: '馴鹿甜品師', src: '/pet/cat_01_ths_outfit_18.webp' },
]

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
