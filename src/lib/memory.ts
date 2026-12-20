// 記憶翻牌 2.0 純引擎：三檔難度（4×3 / 4×4 / 5×4）、即時輪流搶分（對了續翻）＋非同步回合制、連對 Combo 倍率、貓眼透視與搗蛋換位功能卡。
import type { Difficulty } from './gomoku.ts'

export type MemorySpecial = 'peek' | 'swap'

export interface MemorySpec {
  cols: number
  rows: number
  pairs: number
  specials: readonly MemorySpecial[]
  mismatchHideMs: number
  /** 高手模式每步翻牌倒數限時（ms）；0 代表不限時。 */
  turnLimitMs: number
}

export const MEMORY_CONFIG: Record<Difficulty, MemorySpec> = {
  easy: { cols: 4, rows: 3, pairs: 6, specials: [], mismatchHideMs: 1150, turnLimitMs: 0 },
  standard: { cols: 4, rows: 4, pairs: 8, specials: ['peek'], mismatchHideMs: 920, turnLimitMs: 0 },
  expert: { cols: 5, rows: 4, pairs: 10, specials: ['peek', 'swap'], mismatchHideMs: 780, turnLimitMs: 12_000 },
}

export const MEMORY_PEEK_MS = 1500
export const FACE_PEEK = 10
export const FACE_SWAP = 11

export interface MemoryFaceInfo {
  id: number
  name: string
  special: MemorySpecial | null
}

export const MEMORY_FACES: readonly MemoryFaceInfo[] = [
  { id: 0, name: '橘子肥貓', special: null },
  { id: 1, name: '三花和貓', special: null },
  { id: 2, name: '暹羅貴族', special: null },
  { id: 3, name: '英短藍貓', special: null },
  { id: 4, name: '布偶甜心', special: null },
  { id: 5, name: '賓士紳士', special: null },
  { id: 6, name: '虎斑探險', special: null },
  { id: 7, name: '雪白波斯', special: null },
  { id: 8, name: '招財捲耳', special: null },
  { id: 9, name: '星空魔法', special: null },
  { id: FACE_PEEK, name: '貓眼透視', special: 'peek' },
  { id: FACE_SWAP, name: '搗蛋換位', special: 'swap' },
]

export function cardSpecialKind(faceId: number): MemorySpecial | null {
  if (faceId === FACE_PEEK) return 'peek'
  if (faceId === FACE_SWAP) return 'swap'
  return null
}

/** 連對 Combo 倍率：第 1 對 ×1、第 2 對 ×2、第 3 對 ×3、第 4 對起 ×4。 */
export function memoryComboMultiplier(combo: number): number {
  if (combo >= 4) return 4
  if (combo === 3) return 3
  if (combo === 2) return 2
  return 1
}

export interface MemoryPendingPeek {
  by: string
  picks: number[]
  /** 選齊兩張後開始計時的結束時間戳（ms）；0 代表尚在點選中。 */
  until: number
}

export interface MemoryLastMatch {
  pair: [number, number]
  by: string
  points: number
  mult: number
  combo: number
  special: MemorySpecial | null
  at: number
  seq: number
}

export interface MemoryLastMismatch {
  pair: [number, number]
  by: string
  at: number
  seq: number
}

export interface MemoryLastSwap {
  a: number
  b: number
  by: string
  at: number
  seq: number
}

export interface MemoryState {
  cards: number[]
  /** 已配對格索引（字串鍵）對應收卡玩家 uid，方便 Firestore 序列化。 */
  matched: Record<string, string>
  open: number[]
  turn: string
  scores: Record<string, number>
  combo: number
  maxCombo: Record<string, number>
  pairs: Record<string, number>
  specialsUsed: Record<string, number>
  pendingPeek: MemoryPendingPeek | null
  lastMatch: MemoryLastMatch | null
  lastMismatch: MemoryLastMismatch | null
  lastSwap: MemoryLastSwap | null
  swapCount: number
  seq: number
  stepAt: number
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

/** 依種子與難度建立公平一致的牌組。 */
export function buildMemoryDeckV2(seed: number, difficulty: Difficulty): number[] {
  const cfg = MEMORY_CONFIG[difficulty]
  const rand = seededRng(seed ^ 0x51a7c3)
  const normalPool = seededShuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], rand)
  const chosen: number[] = []
  if (cfg.specials.includes('peek')) chosen.push(FACE_PEEK)
  if (cfg.specials.includes('swap')) chosen.push(FACE_SWAP)
  while (chosen.length < cfg.pairs) chosen.push(normalPool[chosen.length - cfg.specials.length])
  return seededShuffle([...chosen, ...chosen], rand)
}

export function createMemoryState(
  seed: number,
  difficulty: Difficulty,
  players: readonly string[],
  firstPlayer: string,
  now: number,
): MemoryState {
  const zero = Object.fromEntries(players.map((p) => [p, 0]))
  return {
    cards: buildMemoryDeckV2(seed, difficulty),
    matched: {},
    open: [],
    turn: firstPlayer,
    scores: { ...zero },
    combo: 0,
    maxCombo: { ...zero },
    pairs: { ...zero },
    specialsUsed: { ...zero },
    pendingPeek: null,
    lastMatch: null,
    lastMismatch: null,
    lastSwap: null,
    swapCount: 0,
    seq: 0,
    stepAt: now,
  }
}

export function isMemoryMatched(state: Pick<MemoryState, 'matched'>, idx: number): boolean {
  return String(idx) in state.matched
}

export function unmatchedIndices(state: Pick<MemoryState, 'cards' | 'matched' | 'open'>): number[] {
  const out: number[] = []
  for (let i = 0; i < state.cards.length; i++) {
    if (!isMemoryMatched(state, i) && !state.open.includes(i)) out.push(i)
  }
  return out
}

export function isMemoryComplete(state: Pick<MemoryState, 'cards' | 'matched'>): boolean {
  return Object.keys(state.matched).length >= state.cards.length
}

/** 若前一次貓眼透視時間已到，自動清理 pendingPeek 讓對局順暢續行。 */
function normalizePeek(state: MemoryState, now: number): MemoryState {
  if (!state.pendingPeek) return state
  if (state.pendingPeek.until > 0 && now >= state.pendingPeek.until) {
    return { ...state, pendingPeek: null }
  }
  return state
}

export interface MemoryFlipResult {
  state: MemoryState
  done: boolean
  outcome: 'open-first' | 'match' | 'mismatch'
  special: MemorySpecial | null
}

/**
 * 翻開一張牌：
 * - 第一張：加入 open，仍由同一玩家續翻。
 * - 第二張配對成功：依連對 Combo 加分（×1–×4）、保持回合（對了續翻）；若為功能卡則觸發貓眼透視或搗蛋換位。
 * - 第二張配對失敗：連對歸零、記錄 lastMismatch 供雙方短暫顯示並輕晃回翻、立即輪到對手。
 */
export function applyMemoryFlip(
  rawState: MemoryState,
  me: string,
  idx: number,
  players: readonly string[],
  difficulty: Difficulty,
  seed: number,
  now: number,
): MemoryFlipResult | null {
  const state = normalizePeek(rawState, now)
  if (state.turn !== me) return null
  if (state.pendingPeek && state.pendingPeek.until === 0) return null
  if (idx < 0 || idx >= state.cards.length) return null
  if (isMemoryMatched(state, idx) || state.open.includes(idx)) return null

  const opp = players.find((p) => p !== me) ?? me
  const nextSeq = state.seq + 1

  // 第一張翻開
  if (state.open.length === 0) {
    return {
      state: {
        ...state,
        pendingPeek: null,
        open: [idx],
        seq: nextSeq,
        stepAt: now,
      },
      done: false,
      outcome: 'open-first',
      special: null,
    }
  }

  const first = state.open[0]
  if (first === idx) return null

  // 配對成功！對了續翻 + Combo 加分
  if (state.cards[first] === state.cards[idx]) {
    const faceId = state.cards[idx]
    const special = cardSpecialKind(faceId)
    const combo = state.combo + 1
    const mult = memoryComboMultiplier(combo)
    const basePts = special ? 15 : 10
    const points = basePts * mult

    const matched = { ...state.matched, [String(first)]: me, [String(idx)]: me }
    const scores = { ...state.scores, [me]: (state.scores[me] ?? 0) + points }
    const maxCombo = { ...state.maxCombo, [me]: Math.max(state.maxCombo[me] ?? 0, combo) }
    const pairs = { ...state.pairs, [me]: (state.pairs[me] ?? 0) + 1 }
    const specialsUsed = special
      ? { ...state.specialsUsed, [me]: (state.specialsUsed[me] ?? 0) + 1 }
      : state.specialsUsed

    let cards = state.cards
    let pendingPeek: MemoryPendingPeek | null = null
    let lastSwap = state.lastSwap
    let swapCount = state.swapCount

    const remaining = cards
      .map((_, i) => i)
      .filter((i) => !(String(i) in matched))

    // 功能卡效果：需仍有至少 2 張未翻卡片時觸發
    if (special === 'peek' && remaining.length >= 2) {
      pendingPeek = { by: me, picks: [], until: 0 }
    } else if (special === 'swap' && remaining.length >= 2) {
      const rand = seededRng(seed ^ ((swapCount + 1) * 0x9e3779b1) ^ nextSeq)
      const picked = seededShuffle(remaining, rand).slice(0, 2)
      const [a, b] = picked[0] < picked[1] ? [picked[0], picked[1]] : [picked[1], picked[0]]
      cards = [...cards]
      ;[cards[a], cards[b]] = [cards[b], cards[a]]
      swapCount += 1
      lastSwap = { a, b, by: me, at: now, seq: nextSeq }
    }

    const nextState: MemoryState = {
      ...state,
      cards,
      matched,
      open: [],
      turn: me,
      scores,
      combo,
      maxCombo,
      pairs,
      specialsUsed,
      pendingPeek,
      lastMatch: { pair: [first, idx], by: me, points, mult, combo, special, at: now, seq: nextSeq },
      lastSwap,
      swapCount,
      seq: nextSeq,
      stepAt: now,
    }
    return {
      state: nextState,
      done: isMemoryComplete(nextState),
      outcome: 'match',
      special,
    }
  }

  // 配對失敗：連對歸零並交棒給對方
  const cfg = MEMORY_CONFIG[difficulty]
  const nextState: MemoryState = {
    ...state,
    pendingPeek: null,
    open: [],
    turn: opp,
    combo: 0,
    lastMismatch: { pair: [first, idx], by: me, at: now, seq: nextSeq },
    seq: nextSeq,
    stepAt: now + cfg.mismatchHideMs,
  }
  return {
    state: nextState,
    done: false,
    outcome: 'mismatch',
    special: null,
  }
}

/** 貓眼透視：由觸發者點選任意 2 張未翻牌，選齊後開放 1.5 秒偷看。 */
export function applyMemoryPeekPick(state: MemoryState, me: string, idx: number, now: number): MemoryState | null {
  const peek = state.pendingPeek
  if (!peek || peek.by !== me || peek.until > 0) return null
  if (idx < 0 || idx >= state.cards.length) return null
  if (isMemoryMatched(state, idx) || state.open.includes(idx) || peek.picks.includes(idx)) return null

  const picks = [...peek.picks, idx]
  const remaining = unmatchedIndices(state)
  const targetCount = Math.min(2, remaining.length)
  const until = picks.length >= targetCount ? now + MEMORY_PEEK_MS : 0
  return {
    ...state,
    pendingPeek: { by: me, picks, until },
    seq: state.seq + 1,
    stepAt: until > 0 ? until : now,
  }
}

/** 略過／提早結束貓眼透視。 */
export function applyMemoryClearPeek(state: MemoryState, me: string, now: number): MemoryState | null {
  if (!state.pendingPeek || state.pendingPeek.by !== me) return null
  return {
    ...state,
    pendingPeek: null,
    seq: state.seq + 1,
    stepAt: now,
  }
}

/** 高手模式每步翻牌超時：自動清掉半翻狀態並交棒給對方，確保快節奏不卡局。 */
export function applyMemoryStepTimeout(
  state: MemoryState,
  players: readonly string[],
  difficulty: Difficulty,
  now: number,
): MemoryState | null {
  const limit = MEMORY_CONFIG[difficulty].turnLimitMs
  if (limit <= 0 || isMemoryComplete(state)) return null
  if (now - state.stepAt < limit) return null
  const opp = players.find((p) => p !== state.turn) ?? state.turn
  return {
    ...state,
    open: [],
    pendingPeek: null,
    combo: 0,
    turn: opp,
    seq: state.seq + 1,
    stepAt: now,
  }
}
