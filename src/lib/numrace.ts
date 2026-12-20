// 數字競速 2.0 純引擎：未來科技競技場三檔難度（輕鬆 1–16、標準 1–25 色彩干擾、高手 1–25 逆序＋雙色奇偶交替＋心算目標題），同種子雙人公平。
import type { Difficulty } from './gomoku.ts'

export type NumRaceVariant = 'asc' | 'desc' | 'parity' | 'math'
export type NumParity = 'odd' | 'even'

export interface NumRaceSpec {
  gridSize: number
  total: number
  penaltyMs: number
  colorNoise: boolean
  breathe: boolean
}

export const NUMRACE_CONFIG: Record<Difficulty, NumRaceSpec> = {
  easy: { gridSize: 4, total: 16, penaltyMs: 1500, colorNoise: false, breathe: false },
  standard: { gridSize: 5, total: 25, penaltyMs: 2000, colorNoise: true, breathe: true },
  expert: { gridSize: 5, total: 25, penaltyMs: 2500, colorNoise: true, breathe: true },
}

export interface NumRaceCell {
  value: number
  /** 色彩干擾／奇偶識別色槽（0..4）。 */
  tone: number
  /** 呼吸動效錯開相位（0..5）。 */
  phase: number
}

export interface NumRaceStep {
  index: number
  target: number
  /** 目標區主顯示文字（數字或心算算式，如 "7 + 8"）。 */
  prompt: string
  /** 模式提示短籤（如 "順序"、"逆序"、"奇數（青）"、"心算"）。 */
  badge: string
  variant: NumRaceVariant
  parity?: NumParity
}

export interface NumRacePlan {
  difficulty: Difficulty
  gridSize: number
  total: number
  penaltyMs: number
  colorNoise: boolean
  breathe: boolean
  cells: NumRaceCell[]
  steps: NumRaceStep[]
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

function seededShuffle<T>(list: readonly T[], rand: () => number): T[] {
  const arr = [...list]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

/** 為目標數 target (1..25) 產生清晰、無歧義的簡單心算算式（+ / − / ×），保證結果精確等於 target。 */
export function buildMathPrompt(target: number, rand: () => number): { prompt: string; answer: number } {
  const candidates: string[] = []
  // 乘法（僅選直觀九九乘法）
  for (let a = 2; a <= 9; a++) {
    if (target % a === 0) {
      const b = target / a
      if (b >= 2 && b <= 9) candidates.push(`${a} × ${b}`)
    }
  }
  // 加法
  if (target >= 4) {
    const a = 2 + Math.floor(rand() * Math.max(1, target - 3))
    const b = target - a
    if (b >= 1) candidates.push(`${a} + ${b}`)
  }
  // 減法
  const sub = 3 + Math.floor(rand() * 14)
  candidates.push(`${target + sub} − ${sub}`)

  const prompt = candidates[Math.floor(rand() * candidates.length)]
  return { prompt, answer: target }
}

/** 驗證算式字串之數值（供測試核對）。 */
export function evalMathPrompt(prompt: string): number {
  const add = prompt.match(/^(\d+)\s*\+\s*(\d+)$/)
  if (add) return Number(add[1]) + Number(add[2])
  const sub = prompt.match(/^(\d+)\s*[−-]\s*(\d+)$/)
  if (sub) return Number(sub[1]) - Number(sub[2])
  const mul = prompt.match(/^(\d+)\s*[×*]\s*(\d+)$/)
  if (mul) return Number(mul[1]) * Number(mul[2])
  return Number(prompt)
}

/** 依固定種子與難度生成雙人完全相同的盤面與目標序列。 */
export function buildNumRacePlan(seed: number, difficulty: Difficulty): NumRacePlan {
  const cfg = NUMRACE_CONFIG[difficulty]
  const rand = seededRng(seed ^ 0x2c9e7b11)

  const values = seededShuffle(Array.from({ length: cfg.total }, (_, i) => i + 1), rand)
  const cells: NumRaceCell[] = values.map((value, idx) => ({
    value,
    tone: difficulty === 'expert' ? (value % 2 === 1 ? 0 : 1) : Math.floor(rand() * 5),
    phase: idx % 6,
  }))

  let steps: NumRaceStep[] = []
  if (difficulty === 'easy' || difficulty === 'standard') {
    steps = Array.from({ length: cfg.total }, (_, i) => ({
      index: i,
      target: i + 1,
      prompt: String(i + 1),
      badge: difficulty === 'easy' ? '順序 1→16' : '順序 1→25',
      variant: 'asc',
    }))
  } else {
    // 高手三段變體（共 25 步，1–25 每個數字恰出現一次）：
    // 1) 第 1–8 步：逆序衝刺 25 → 18
    const descTargets = [25, 24, 23, 22, 21, 20, 19, 18]
    const descSteps: NumRaceStep[] = descTargets.map((n, i) => ({
      index: i,
      target: n,
      prompt: String(n),
      badge: '逆序衝刺',
      variant: 'desc',
    }))

    // 2) 第 9–17 步：雙色奇偶交替（由種子決定起始偶或奇，保持嚴格奇偶交錯）
    const oddPool = [17, 15, 13, 11, 9]
    const evenPool = [2, 4, 6, 8, 10]
    const oddFirst = rand() < 0.5
    const parityTargets: number[] = []
    let oi = 0
    let ei = 0
    for (let k = 0; k < 9; k++) {
      const wantOdd = oddFirst ? k % 2 === 0 : k % 2 === 1
      parityTargets.push(wantOdd ? oddPool[oi++] : evenPool[ei++])
    }
    const paritySteps: NumRaceStep[] = parityTargets.map((n, i) => {
      const parity: NumParity = n % 2 === 1 ? 'odd' : 'even'
      return {
        index: descSteps.length + i,
        target: n,
        prompt: String(n),
        badge: parity === 'odd' ? '青色奇數' : '桃紅偶數',
        variant: 'parity',
        parity,
      }
    })

    // 3) 第 18–25 步：心算目標題（剩餘 8 個未點數字全部化為心算題）
    const used = new Set([...descTargets, ...parityTargets])
    const mathTargets = seededShuffle(
      Array.from({ length: 25 }, (_, i) => i + 1).filter((n) => !used.has(n)),
      rand,
    )
    const mathSteps: NumRaceStep[] = mathTargets.map((n, i) => ({
      index: descSteps.length + paritySteps.length + i,
      target: n,
      prompt: buildMathPrompt(n, rand).prompt,
      badge: '心算目標',
      variant: 'math',
    }))

    steps = [...descSteps, ...paritySteps, ...mathSteps]
  }

  return {
    difficulty,
    gridSize: cfg.gridSize,
    total: cfg.total,
    penaltyMs: cfg.penaltyMs,
    colorNoise: cfg.colorNoise,
    breathe: cfg.breathe,
    cells,
    steps,
  }
}

export interface NumRaceState {
  stepIdx: number
  combo: number
  maxCombo: number
  errors: number
  penaltyMs: number
  doneValues: number[]
  finished: boolean
  finalMs: number | null
}

export function initialNumRaceState(): NumRaceState {
  return {
    stepIdx: 0,
    combo: 0,
    maxCombo: 0,
    errors: 0,
    penaltyMs: 0,
    doneValues: [],
    finished: false,
    finalMs: null,
  }
}

export interface NumRaceTapResult {
  state: NumRaceState
  hit: boolean
  finished: boolean
}

export function applyNumRaceTap(
  state: NumRaceState,
  plan: NumRacePlan,
  value: number,
  elapsedMs: number,
): NumRaceTapResult {
  if (state.finished) return { state, hit: false, finished: true }
  const step = plan.steps[state.stepIdx]
  if (!step) return { state, hit: false, finished: true }

  if (value === step.target) {
    const combo = state.combo + 1
    const maxCombo = Math.max(state.maxCombo, combo)
    const stepIdx = state.stepIdx + 1
    const doneValues = [...state.doneValues, value]
    const finished = stepIdx >= plan.total
    const finalMs = finished ? Math.max(100, Math.round(elapsedMs + state.penaltyMs)) : null
    return {
      state: { ...state, stepIdx, combo, maxCombo, doneValues, finished, finalMs },
      hit: true,
      finished,
    }
  }

  return {
    state: {
      ...state,
      combo: 0,
      errors: state.errors + 1,
      penaltyMs: state.penaltyMs + plan.penaltyMs,
    },
    hit: false,
    finished: false,
  }
}

/** 連擊充能條百分比（每 10 連滿載 100%）。 */
export function comboChargePct(combo: number): number {
  return Math.min(100, combo * 10)
}
