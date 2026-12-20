// 貓咪快手 2.0 引擎：夏日祭典波次生成、Combo 倍率、黃金罐頭、睡貓炸彈、狂熱時間（最後 10 秒雙倍）與高手假動作閃避。
import type { Difficulty } from './gomoku.ts'

export const CATTAP_DURATION_MS = 30_000
export const CATTAP_FEVER_START_MS = 20_000

export type CatTargetKind = 'cat' | 'golden' | 'bomb' | 'feint'

export interface CatTarget {
  id: number
  at: number
  dur: number
  cell: number
  kind: CatTargetKind
  /** 高手假動作：出現後經過 feintAt 毫秒瞬間閃位至 altCell。 */
  feintAt?: number
  altCell?: number
}

export interface CatTapConfig {
  minGap: number
  maxGap: number
  dur: number
  maxActive: number
  bombChance: number
  goldenChance: number
  feintChance: number
}

export const CATTAP_CONFIG: Record<Difficulty, CatTapConfig> = {
  easy: { minGap: 680, maxGap: 980, dur: 1280, maxActive: 2, bombChance: 0, goldenChance: 0.18, feintChance: 0 },
  standard: { minGap: 430, maxGap: 680, dur: 960, maxActive: 3, bombChance: 0.21, goldenChance: 0.16, feintChance: 0 },
  expert: { minGap: 270, maxGap: 470, dur: 780, maxActive: 4, bombChance: 0.24, goldenChance: 0.15, feintChance: 0.24 },
}

function seededRng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function comboMultiplier(combo: number): number {
  if (combo >= 10) return 4
  if (combo >= 6) return 3
  if (combo >= 3) return 2
  return 1
}

export function isFeverTime(t: number): boolean {
  return t >= CATTAP_FEVER_START_MS && t < CATTAP_DURATION_MS
}

/** 取得目標於時間 t 所在洞口（高手假動作會於中途閃移）。 */
export function targetCellAt(target: CatTarget, t: number): number {
  if (target.kind === 'feint' && target.feintAt !== undefined && target.altCell !== undefined && t >= target.at + target.feintAt) {
    return target.altCell
  }
  return target.cell
}

/** 按同一種子與難度生成確定性的 30 秒祭典目標波次（保證同洞不重疊）。 */
export function buildCatTapPlan(seed: number, difficulty: Difficulty): CatTarget[] {
  const cfg = CATTAP_CONFIG[difficulty]
  const rand = seededRng(seed ^ (difficulty === 'easy' ? 0x111 : difficulty === 'expert' ? 0x333 : 0x222))
  const list: CatTarget[] = []
  const busyUntil = Array<number>(9).fill(0)
  let id = 0

  for (let at = 450; at < CATTAP_DURATION_MS - 650; ) {
    const fever = at >= CATTAP_FEVER_START_MS
    const activeCount = list.filter((p) => p.at <= at && at < p.at + p.dur).length
    if (activeCount < cfg.maxActive) {
      const free = Array.from({ length: 9 }, (_, i) => i).filter((c) => busyUntil[c] <= at)
      if (free.length > 0) {
        const cell = free[Math.floor(rand() * free.length)]
        const roll = rand()
        let kind: CatTargetKind = 'cat'
        if (roll < cfg.bombChance) kind = 'bomb'
        else if (roll < cfg.bombChance + cfg.goldenChance) kind = 'golden'
        else if (roll < cfg.bombChance + cfg.goldenChance + cfg.feintChance && free.length >= 2) kind = 'feint'

        const dur = Math.round(cfg.dur * (fever ? 0.9 : 1) * (kind === 'golden' ? 0.88 : 1))
        const target: CatTarget = { id: id++, at, dur, cell, kind }
        busyUntil[cell] = at + dur + 120

        if (kind === 'feint') {
          const altPool = free.filter((c) => c !== cell)
          const altCell = altPool[Math.floor(rand() * altPool.length)]
          target.feintAt = Math.round(dur * 0.36)
          target.altCell = altCell
          busyUntil[altCell] = at + dur + 120
        }
        list.push(target)
      }
    }
    const pace = fever ? 0.78 : 1
    const gap = Math.round((cfg.minGap + rand() * (cfg.maxGap - cfg.minGap)) * pace)
    at += gap
  }
  return list
}

export interface CatTapState {
  score: number
  combo: number
  maxCombo: number
  hits: number
  goldenHits: number
  bombHits: number
}

export const initialCatTapState = (): CatTapState => ({
  score: 0,
  combo: 0,
  maxCombo: 0,
  hits: 0,
  goldenHits: 0,
  bombHits: 0,
})

export interface TapOutcome {
  state: CatTapState
  delta: number
  mult: number
  fever: boolean
  isBomb: boolean
  isGolden: boolean
}

/** 計算拍中目標後的得分、連擊倍率與狂熱加成。 */
export function applyCatTapHit(prev: CatTapState, target: CatTarget, t: number): TapOutcome {
  const fever = isFeverTime(t)
  if (target.kind === 'bomb') {
    const delta = -20
    return {
      state: {
        ...prev,
        score: Math.max(0, prev.score + delta),
        combo: 0,
        bombHits: prev.bombHits + 1,
      },
      delta,
      mult: 1,
      fever,
      isBomb: true,
      isGolden: false,
    }
  }
  const combo = prev.combo + 1
  const mult = comboMultiplier(combo)
  const base = target.kind === 'golden' ? 30 : target.kind === 'feint' ? 18 : 10
  const delta = base * mult * (fever ? 2 : 1)
  return {
    state: {
      score: prev.score + delta,
      combo,
      maxCombo: Math.max(prev.maxCombo, combo),
      hits: prev.hits + 1,
      goldenHits: prev.goldenHits + (target.kind === 'golden' ? 1 : 0),
      bombHits: prev.bombHits,
    },
    delta,
    mult,
    fever,
    isBomb: false,
    isGolden: target.kind === 'golden',
  }
}
