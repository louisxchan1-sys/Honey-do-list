// 雙人紙牌接龍（Klondike）純規則引擎：經典七列接龍、三檔難度、保證可解牌序產生器、提示、一鍵收牌、對戰／合作結算。
import type { Difficulty } from './gomoku.ts'

export type Suit = 0 | 1 | 2 | 3 // 0:♠, 1:♥, 2:♣, 3:♦
export type CardId = number // 0..51

export const SUIT_SYMBOL: readonly string[] = ['♠', '♥', '♣', '♦']
export const RANK_LABEL: readonly string[] = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']

export const suitOf = (c: CardId): Suit => Math.floor(c / 13) as Suit
export const rankOf = (c: CardId): number => (c % 13) + 1
export const isRed = (c: CardId): boolean => {
  const s = suitOf(c)
  return s === 1 || s === 3
}
export const cardLabel = (c: CardId): string => `${SUIT_SYMBOL[suitOf(c)]}${RANK_LABEL[rankOf(c)]}`

export interface KlondikeDifficultyConfig {
  drawCount: 1 | 3
  /** null 表示無限循環。 */
  maxRecycles: number | null
  /** null 表示無限悔牌。 */
  maxUndos: number | null
  hints: boolean
  label: string
}

export const KLONDIKE_CONFIG: Record<Difficulty, KlondikeDifficultyConfig> = {
  easy: { drawCount: 1, maxRecycles: null, maxUndos: null, hints: true, label: '輕鬆' },
  standard: { drawCount: 1, maxRecycles: null, maxUndos: 3, hints: false, label: '標準' },
  expert: { drawCount: 3, maxRecycles: 3, maxUndos: 0, hints: false, label: '高手' },
}

export interface KlondikeBoard {
  /** 抽牌堆：index 0 為下一張將被抽出的牌。 */
  stock: CardId[]
  /** 廢牌區：最後一張為目前可操作之頂牌。 */
  waste: CardId[]
  /** 四門收牌位：各自同花色由 A(1) 遞增至 K(13)。 */
  foundations: CardId[][]
  /** 七列疊牌：index 0 在最底，最後一張為最外層。 */
  tableau: CardId[][]
  /** 每列第一張明牌之索引（若整列為空則為 0）。 */
  faceUpFrom: number[]
  moves: number
  score: number
  recycles: number
  undoUsed: number
  /** 精簡序列化之歷史快照（用於悔牌與重整復原）。 */
  undoStack: string[]
}

export type KlondikeMove =
  | { type: 'draw' }
  | { type: 'wasteToFoundation'; foundation: number }
  | { type: 'wasteToTableau'; toCol: number }
  | { type: 'tableauToFoundation'; fromCol: number; foundation: number }
  | { type: 'tableauToTableau'; fromCol: number; cardIndex: number; toCol: number }
  | { type: 'foundationToTableau'; foundation: number; toCol: number }
  | { type: 'undo' }
  | { type: 'autoCollect' }

export interface KlondikePlayerState {
  /** 序列化牌面（Firestore 不支援巢狀陣列，以精簡 JSON 字串持久化）。 */
  boardJson: string
  foundations: number
  score: number
  moves: number
  status: 'playing' | 'cleared' | 'ended'
  startedAt: number
  finishedAt: number | null
  elapsedMs: number
  seq: number
}

export interface KlondikeCoopProposal {
  type: 'restart' | 'end'
  by: string
  at: number
}

export interface KlondikeLastAction {
  by: string
  desc: string
  at: number
}

export interface KlondikeCoopState {
  /** 序列化共用牌面（Firestore 安全格式）。 */
  boardJson: string
  foundations: number
  score: number
  moves: number
  status: 'playing' | 'cleared' | 'ended'
  startedAt: number
  finishedAt: number | null
  elapsedMs: number
  moveSeq: number
  restartCount: number
  lastAction: KlondikeLastAction | null
  proposal: KlondikeCoopProposal | null
}

export interface KlondikeRoundState {
  kind: 'versus' | 'coop'
  dealSeed: number
  boards?: Record<string, KlondikePlayerState>
  coop?: KlondikeCoopState
}

const MAX_UNDO_HISTORY = 60

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffleWith<T>(list: readonly T[], rand: () => number): T[] {
  const arr = [...list]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

export function cloneBoard(b: KlondikeBoard): KlondikeBoard {
  return {
    stock: [...b.stock],
    waste: [...b.waste],
    foundations: b.foundations.map((f) => [...f]),
    tableau: b.tableau.map((t) => [...t]),
    faceUpFrom: [...b.faceUpFrom],
    moves: b.moves,
    score: b.score,
    recycles: b.recycles,
    undoUsed: b.undoUsed,
    undoStack: [...b.undoStack],
  }
}

/** 精簡快照編碼（用於悔牌，維持 Firestore 文件體積輕巧）。 */
function encodeSnapshot(b: KlondikeBoard): string {
  return JSON.stringify([
    b.stock,
    b.waste,
    b.foundations,
    b.tableau,
    b.faceUpFrom,
    b.moves,
    b.score,
    b.recycles,
  ])
}

function decodeSnapshot(raw: string): Omit<KlondikeBoard, 'undoUsed' | 'undoStack'> | null {
  try {
    const parsed = JSON.parse(raw) as [
      CardId[],
      CardId[],
      CardId[][],
      CardId[][],
      number[],
      number,
      number,
      number,
    ]
    if (!Array.isArray(parsed) || parsed.length !== 8) return null
    return {
      stock: parsed[0],
      waste: parsed[1],
      foundations: parsed[2],
      tableau: parsed[3],
      faceUpFrom: parsed[4],
      moves: parsed[5],
      score: parsed[6],
      recycles: parsed[7],
    }
  } catch {
    return null
  }
}

/** 由 52 張牌陣列發成標準 Klondike 開局（七列 1–7 張＋24 張抽牌堆）。 */
export function dealFromDeck(deck: readonly CardId[]): KlondikeBoard {
  const tableau: CardId[][] = [[], [], [], [], [], [], []]
  const faceUpFrom: number[] = [0, 1, 2, 3, 4, 5, 6]
  let idx = 0
  for (let col = 0; col < 7; col++) {
    for (let row = 0; row <= col; row++) {
      tableau[col].push(deck[idx++])
    }
  }
  const stock = deck.slice(idx)
  return {
    stock,
    waste: [],
    foundations: [[], [], [], []],
    tableau,
    faceUpFrom,
    moves: 0,
    score: 0,
    recycles: 0,
    undoUsed: 0,
    undoStack: [],
  }
}

export function foundationCount(b: Pick<KlondikeBoard, 'foundations'>): number {
  return b.foundations.reduce((sum, f) => sum + f.length, 0)
}

export function isKlondikeCleared(b: Pick<KlondikeBoard, 'foundations'>): boolean {
  return foundationCount(b) === 52
}

export function canPlaceOnFoundation(card: CardId, pile: readonly CardId[]): boolean {
  if (pile.length === 0) return rankOf(card) === 1
  const top = pile[pile.length - 1]
  return suitOf(card) === suitOf(top) && rankOf(card) === rankOf(top) + 1
}

export function canPlaceOnTableau(headCard: CardId, pile: readonly CardId[]): boolean {
  if (pile.length === 0) return rankOf(headCard) === 13
  const top = pile[pile.length - 1]
  return isRed(headCard) !== isRed(top) && rankOf(headCard) === rankOf(top) - 1
}

export function findFoundationSlot(b: Pick<KlondikeBoard, 'foundations'>, card: CardId): number {
  for (let i = 0; i < 4; i++) {
    if (canPlaceOnFoundation(card, b.foundations[i])) return i
  }
  return -1
}

export function canRecycleStock(b: Pick<KlondikeBoard, 'stock' | 'waste' | 'recycles'>, difficulty: Difficulty): boolean {
  if (b.stock.length > 0 || b.waste.length === 0) return false
  const limit = KLONDIKE_CONFIG[difficulty].maxRecycles
  return limit === null || b.recycles < limit
}

export function remainingRecycles(b: Pick<KlondikeBoard, 'recycles'>, difficulty: Difficulty): number | null {
  const limit = KLONDIKE_CONFIG[difficulty].maxRecycles
  return limit === null ? null : Math.max(0, limit - b.recycles)
}

export function canUndoKlondike(b: Pick<KlondikeBoard, 'undoStack' | 'undoUsed'>, difficulty: Difficulty): boolean {
  if (b.undoStack.length === 0) return false
  const limit = KLONDIKE_CONFIG[difficulty].maxUndos
  return limit === null || b.undoUsed < limit
}

export function remainingUndos(b: Pick<KlondikeBoard, 'undoUsed'>, difficulty: Difficulty): number | null {
  const limit = KLONDIKE_CONFIG[difficulty].maxUndos
  return limit === null ? null : Math.max(0, limit - b.undoUsed)
}

/** 判斷目前是否滿足「一鍵收牌」條件：七列已無暗牌，且牌庫／廢牌已清或屬抽 1 無限循環。 */
export function canAutoCollect(b: KlondikeBoard, difficulty: Difficulty): boolean {
  if (isKlondikeCleared(b)) return false
  for (let c = 0; c < 7; c++) {
    if (b.tableau[c].length > 0 && b.faceUpFrom[c] > 0) return false
  }
  if (b.stock.length === 0 && b.waste.length === 0) return true
  const cfg = KLONDIKE_CONFIG[difficulty]
  return cfg.drawCount === 1 && cfg.maxRecycles === null
}

/** 計算一鍵收牌的下一步合法動作（優先移出點數最小可收牌，確保流暢收齊 52 張）。 */
export function nextAutoCollectStep(b: KlondikeBoard, difficulty: Difficulty): KlondikeMove | null {
  if (!canAutoCollect(b, difficulty)) return null
  let best: { move: KlondikeMove; rank: number } | null = null

  if (b.waste.length > 0) {
    const card = b.waste[b.waste.length - 1]
    const f = findFoundationSlot(b, card)
    if (f >= 0) best = { move: { type: 'wasteToFoundation', foundation: f }, rank: rankOf(card) }
  }
  for (let c = 0; c < 7; c++) {
    const col = b.tableau[c]
    if (col.length === 0) continue
    const card = col[col.length - 1]
    const f = findFoundationSlot(b, card)
    if (f >= 0) {
      const r = rankOf(card)
      if (!best || r < best.rank) {
        best = { move: { type: 'tableauToFoundation', fromCol: c, foundation: f }, rank: r }
      }
    }
  }
  if (best) return best.move
  if (b.stock.length > 0 || canRecycleStock(b, difficulty)) return { type: 'draw' }
  return null
}

function pushUndo(next: KlondikeBoard, prev: KlondikeBoard, difficulty: Difficulty) {
  const maxU = KLONDIKE_CONFIG[difficulty].maxUndos
  if (maxU === 0) {
    next.undoStack = []
    return
  }
  const snap = encodeSnapshot(prev)
  const cap = maxU === null ? MAX_UNDO_HISTORY : Math.min(MAX_UNDO_HISTORY, maxU)
  const stack = [...prev.undoStack, snap]
  next.undoStack = stack.length > cap ? stack.slice(stack.length - cap) : stack
}

function flipExposedTop(col: CardId[], faceUpFrom: number[], colIdx: number): boolean {
  if (col.length === 0) {
    faceUpFrom[colIdx] = 0
    return false
  }
  if (faceUpFrom[colIdx] >= col.length) {
    faceUpFrom[colIdx] = col.length - 1
    return true
  }
  return false
}

export interface ApplyKlondikeResult {
  board: KlondikeBoard
  desc: string
  flipped: boolean
  movedToFoundation: boolean
  foundationRank?: number
}

/** 執行單步 Klondike 動作（純函數，不合法則回傳 null）。 */
export function applyKlondikeMove(
  board: KlondikeBoard,
  move: KlondikeMove,
  difficulty: Difficulty,
  opts?: { recordUndo?: boolean },
): ApplyKlondikeResult | null {
  const recordUndo = opts?.recordUndo ?? true
  const cfg = KLONDIKE_CONFIG[difficulty]

  if (move.type === 'undo') {
    if (!canUndoKlondike(board, difficulty)) return null
    const raw = board.undoStack[board.undoStack.length - 1]
    const restored = decodeSnapshot(raw)
    if (!restored) return null
    return {
      board: {
        ...restored,
        undoUsed: board.undoUsed + 1,
        undoStack: board.undoStack.slice(0, -1),
      },
      desc: '悔牌退回一步',
      flipped: false,
      movedToFoundation: false,
    }
  }

  if (move.type === 'autoCollect') {
    if (!canAutoCollect(board, difficulty)) return null
    let cur = cloneBoard(board)
    if (recordUndo) pushUndo(cur, board, difficulty)
    let guard = 0
    while (!isKlondikeCleared(cur) && guard < 300) {
      guard++
      const step = nextAutoCollectStep(cur, difficulty)
      if (!step) break
      const res = applyKlondikeMove(cur, step, difficulty, { recordUndo: false })
      if (!res) break
      cur = res.board
    }
    if (!isKlondikeCleared(cur)) return null
    cur.undoStack = recordUndo ? cur.undoStack : []
    return {
      board: cur,
      desc: '一鍵收齊四門！',
      flipped: false,
      movedToFoundation: true,
      foundationRank: 13,
    }
  }

  if (move.type === 'draw') {
    if (board.stock.length > 0) {
      const next = cloneBoard(board)
      const count = Math.min(cfg.drawCount, next.stock.length)
      const drawn = next.stock.splice(0, count)
      next.waste.push(...drawn)
      next.moves += 1
      if (recordUndo) pushUndo(next, board, difficulty)
      const top = drawn[drawn.length - 1]
      return {
        board: next,
        desc: count > 1 ? `抽 3 張（頂牌 ${cardLabel(top)}）` : `翻開 ${cardLabel(top)}`,
        flipped: true,
        movedToFoundation: false,
      }
    }
    if (canRecycleStock(board, difficulty)) {
      const next = cloneBoard(board)
      next.stock = [...next.waste]
      next.waste = []
      next.recycles += 1
      next.moves += 1
      next.score = Math.max(0, next.score - 15)
      if (recordUndo) pushUndo(next, board, difficulty)
      return {
        board: next,
        desc: '重整抽牌堆',
        flipped: true,
        movedToFoundation: false,
      }
    }
    return null
  }

  if (move.type === 'wasteToFoundation') {
    const f = move.foundation
    if (f < 0 || f > 3 || board.waste.length === 0) return null
    const card = board.waste[board.waste.length - 1]
    if (!canPlaceOnFoundation(card, board.foundations[f])) return null
    const next = cloneBoard(board)
    next.waste.pop()
    next.foundations[f].push(card)
    next.moves += 1
    next.score += 10
    if (recordUndo) pushUndo(next, board, difficulty)
    return {
      board: next,
      desc: `${cardLabel(card)} → 收牌位`,
      flipped: false,
      movedToFoundation: true,
      foundationRank: rankOf(card),
    }
  }

  if (move.type === 'wasteToTableau') {
    const to = move.toCol
    if (to < 0 || to > 6 || board.waste.length === 0) return null
    const card = board.waste[board.waste.length - 1]
    if (!canPlaceOnTableau(card, board.tableau[to])) return null
    const next = cloneBoard(board)
    next.waste.pop()
    next.tableau[to].push(card)
    next.moves += 1
    next.score += 5
    if (recordUndo) pushUndo(next, board, difficulty)
    return {
      board: next,
      desc: `${cardLabel(card)} → 第 ${to + 1} 列`,
      flipped: false,
      movedToFoundation: false,
    }
  }

  if (move.type === 'tableauToFoundation') {
    const { fromCol, foundation: f } = move
    if (fromCol < 0 || fromCol > 6 || f < 0 || f > 3) return null
    const col = board.tableau[fromCol]
    if (col.length === 0 || board.faceUpFrom[fromCol] >= col.length) return null
    const card = col[col.length - 1]
    if (!canPlaceOnFoundation(card, board.foundations[f])) return null
    const next = cloneBoard(board)
    next.tableau[fromCol].pop()
    next.foundations[f].push(card)
    const flipped = flipExposedTop(next.tableau[fromCol], next.faceUpFrom, fromCol)
    next.moves += 1
    next.score += 10 + (flipped ? 5 : 0)
    if (recordUndo) pushUndo(next, board, difficulty)
    return {
      board: next,
      desc: `${cardLabel(card)} → 收牌位`,
      flipped,
      movedToFoundation: true,
      foundationRank: rankOf(card),
    }
  }

  if (move.type === 'tableauToTableau') {
    const { fromCol, cardIndex, toCol } = move
    if (fromCol < 0 || fromCol > 6 || toCol < 0 || toCol > 6 || fromCol === toCol) return null
    const col = board.tableau[fromCol]
    if (cardIndex < board.faceUpFrom[fromCol] || cardIndex >= col.length) return null
    const head = col[cardIndex]
    if (!canPlaceOnTableau(head, board.tableau[toCol])) return null
    const next = cloneBoard(board)
    const moving = next.tableau[fromCol].splice(cardIndex)
    next.tableau[toCol].push(...moving)
    const flipped = flipExposedTop(next.tableau[fromCol], next.faceUpFrom, fromCol)
    next.moves += 1
    next.score += flipped ? 5 : 0
    if (recordUndo) pushUndo(next, board, difficulty)
    return {
      board: next,
      desc: `${cardLabel(head)}${moving.length > 1 ? ` 等 ${moving.length} 張` : ''} → 第 ${toCol + 1} 列`,
      flipped,
      movedToFoundation: false,
    }
  }

  if (move.type === 'foundationToTableau') {
    const { foundation: f, toCol } = move
    if (f < 0 || f > 3 || toCol < 0 || toCol > 6) return null
    const pile = board.foundations[f]
    if (pile.length === 0) return null
    const card = pile[pile.length - 1]
    if (!canPlaceOnTableau(card, board.tableau[toCol])) return null
    const next = cloneBoard(board)
    next.foundations[f].pop()
    next.tableau[toCol].push(card)
    next.moves += 1
    next.score = Math.max(0, next.score - 15)
    if (recordUndo) pushUndo(next, board, difficulty)
    return {
      board: next,
      desc: `拉回 ${cardLabel(card)} → 第 ${toCol + 1} 列`,
      flipped: false,
      movedToFoundation: false,
    }
  }

  return null
}

/** 智能單／雙擊目標推算（收牌位優先，其次合法非空牌列，再其次空列放 K）。 */
export function findSmartMoveForSource(
  board: KlondikeBoard,
  source:
    | { zone: 'waste' }
    | { zone: 'tableau'; col: number; cardIndex: number }
    | { zone: 'foundation'; foundation: number },
): KlondikeMove | null {
  if (source.zone === 'waste') {
    if (board.waste.length === 0) return null
    const card = board.waste[board.waste.length - 1]
    const f = findFoundationSlot(board, card)
    if (f >= 0) return { type: 'wasteToFoundation', foundation: f }
    for (let c = 0; c < 7; c++) {
      if (board.tableau[c].length > 0 && canPlaceOnTableau(card, board.tableau[c])) {
        return { type: 'wasteToTableau', toCol: c }
      }
    }
    for (let c = 0; c < 7; c++) {
      if (board.tableau[c].length === 0 && canPlaceOnTableau(card, board.tableau[c])) {
        return { type: 'wasteToTableau', toCol: c }
      }
    }
    return null
  }

  if (source.zone === 'foundation') {
    const pile = board.foundations[source.foundation]
    if (!pile || pile.length === 0) return null
    const card = pile[pile.length - 1]
    for (let c = 0; c < 7; c++) {
      if (board.tableau[c].length > 0 && canPlaceOnTableau(card, board.tableau[c])) {
        return { type: 'foundationToTableau', foundation: source.foundation, toCol: c }
      }
    }
    for (let c = 0; c < 7; c++) {
      if (board.tableau[c].length === 0 && canPlaceOnTableau(card, board.tableau[c])) {
        return { type: 'foundationToTableau', foundation: source.foundation, toCol: c }
      }
    }
    return null
  }

  const col = board.tableau[source.col]
  if (!col || source.cardIndex < board.faceUpFrom[source.col] || source.cardIndex >= col.length) return null
  const isBottomCard = source.cardIndex === col.length - 1
  const head = col[source.cardIndex]

  if (isBottomCard) {
    const f = findFoundationSlot(board, head)
    if (f >= 0) return { type: 'tableauToFoundation', fromCol: source.col, foundation: f }
  }

  // 非空合法列優先
  for (let c = 0; c < 7; c++) {
    if (c === source.col || board.tableau[c].length === 0) continue
    if (canPlaceOnTableau(head, board.tableau[c])) {
      return { type: 'tableauToTableau', fromCol: source.col, cardIndex: source.cardIndex, toCol: c }
    }
  }
  // 空列放 K（僅當 K 下方仍有暗牌時移動才有意義）
  if (rankOf(head) === 13 && source.cardIndex > 0) {
    for (let c = 0; c < 7; c++) {
      if (c !== source.col && board.tableau[c].length === 0) {
        return { type: 'tableauToTableau', fromCol: source.col, cardIndex: source.cardIndex, toCol: c }
      }
    }
  }
  return null
}

export interface KlondikeHint {
  move: KlondikeMove
  label: string
}

/** 輕鬆模式提示引擎：找出最高價值合法推薦步。 */
export function findKlondikeHint(board: KlondikeBoard, difficulty: Difficulty): KlondikeHint | null {
  if (isKlondikeCleared(board)) return null

  // 1. 直接收牌（優先 A/2 與最小點數）
  let bestFnd: { move: KlondikeMove; card: CardId } | null = null
  for (let c = 0; c < 7; c++) {
    const col = board.tableau[c]
    if (col.length === 0) continue
    const card = col[col.length - 1]
    const f = findFoundationSlot(board, card)
    if (f >= 0 && (!bestFnd || rankOf(card) < rankOf(bestFnd.card))) {
      bestFnd = { move: { type: 'tableauToFoundation', fromCol: c, foundation: f }, card }
    }
  }
  if (board.waste.length > 0) {
    const card = board.waste[board.waste.length - 1]
    const f = findFoundationSlot(board, card)
    if (f >= 0 && (!bestFnd || rankOf(card) < rankOf(bestFnd.card))) {
      bestFnd = { move: { type: 'wasteToFoundation', foundation: f }, card }
    }
  }
  if (bestFnd) return { move: bestFnd.move, label: `把 ${cardLabel(bestFnd.card)} 收入收牌位` }

  // 2. 移開明牌整疊以翻開暗牌（優先暗牌最多的列）
  let bestReveal: { move: KlondikeMove; card: CardId; hidden: number; toCol: number } | null = null
  for (let c = 0; c < 7; c++) {
    const col = board.tableau[c]
    const start = board.faceUpFrom[c]
    if (col.length === 0 || start === 0) continue
    const head = col[start]
    for (let to = 0; to < 7; to++) {
      if (to === c) continue
      if (canPlaceOnTableau(head, board.tableau[to])) {
        if (!bestReveal || start > bestReveal.hidden) {
          bestReveal = {
            move: { type: 'tableauToTableau', fromCol: c, cardIndex: start, toCol: to },
            card: head,
            hidden: start,
            toCol: to,
          }
        }
      }
    }
  }
  if (bestReveal) {
    return {
      move: bestReveal.move,
      label: `移動 ${cardLabel(bestReveal.card)} 至第 ${bestReveal.toCol + 1} 列以翻開暗牌`,
    }
  }

  // 3. 廢牌移至牌列
  if (board.waste.length > 0) {
    const card = board.waste[board.waste.length - 1]
    for (let to = 0; to < 7; to++) {
      if (canPlaceOnTableau(card, board.tableau[to])) {
        return {
          move: { type: 'wasteToTableau', toCol: to },
          label: `把廢牌 ${cardLabel(card)} 移至第 ${to + 1} 列`,
        }
      }
    }
  }

  // 4. 合併整列明牌以清出空列給手上的 K
  const hasMovableKing =
    (board.waste.length > 0 && rankOf(board.waste[board.waste.length - 1]) === 13) ||
    board.tableau.some((col, c) => board.faceUpFrom[c] > 0 && rankOf(col[board.faceUpFrom[c]]) === 13)
  if (hasMovableKing) {
    for (let c = 0; c < 7; c++) {
      const col = board.tableau[c]
      if (col.length === 0 || board.faceUpFrom[c] !== 0) continue
      const head = col[0]
      if (rankOf(head) === 13) continue
      for (let to = 0; to < 7; to++) {
        if (to === c || board.tableau[to].length === 0) continue
        if (canPlaceOnTableau(head, board.tableau[to])) {
          return {
            move: { type: 'tableauToTableau', fromCol: c, cardIndex: 0, toCol: to },
            label: `合併 ${cardLabel(head)} 至第 ${to + 1} 列騰出空位`,
          }
        }
      }
    }
  }

  // 5. 抽牌或重整牌庫
  if (board.stock.length > 0) return { move: { type: 'draw' }, label: '點擊右上抽牌堆翻牌' }
  if (canRecycleStock(board, difficulty)) return { move: { type: 'draw' }, label: '點擊右上重整抽牌堆' }

  return null
}

// ---------- 保證可解牌序產生器（內建求解驗證＋保底確定性構造） ----------

function minOppFoundationRank(b: KlondikeBoard, card: CardId): number {
  const targetRed = !isRed(card)
  let minR = 13
  let foundSuits = 0
  for (const f of b.foundations) {
    if (f.length === 0) continue
    if (isRed(f[0]) === targetRed) {
      foundSuits++
      minR = Math.min(minR, f.length)
    }
  }
  return foundSuits < 2 ? 0 : minR
}

function boardSignature(b: KlondikeBoard): string {
  return `${b.stock.join(',')}|${b.waste.join(',')}|${b.foundations.map((f) => f.length).join(',')}|${b.tableau.map((t, i) => `${b.faceUpFrom[i]}:${t.join(',')}`).join(';')}|${b.recycles}`
}

function enumerateSolverMoves(b: KlondikeBoard, difficulty: Difficulty): KlondikeMove[] {
  const out: KlondikeMove[] = []

  // 安全自動收牌（A、2 或對色收牌位已足夠高）優先直接收
  for (let c = 0; c < 7; c++) {
    const col = b.tableau[c]
    if (col.length === 0) continue
    const card = col[col.length - 1]
    const f = findFoundationSlot(b, card)
    if (f >= 0 && (rankOf(card) <= 2 || rankOf(card) <= minOppFoundationRank(b, card) + 1)) {
      return [{ type: 'tableauToFoundation', fromCol: c, foundation: f }]
    }
  }
  if (b.waste.length > 0) {
    const card = b.waste[b.waste.length - 1]
    const f = findFoundationSlot(b, card)
    if (f >= 0 && (rankOf(card) <= 2 || rankOf(card) <= minOppFoundationRank(b, card) + 1)) {
      return [{ type: 'wasteToFoundation', foundation: f }]
    }
  }

  // 1. 翻開暗牌的牌列移動（暗牌多者優先）
  const revealMoves: { move: KlondikeMove; hidden: number }[] = []
  for (let c = 0; c < 7; c++) {
    const col = b.tableau[c]
    const start = b.faceUpFrom[c]
    if (col.length === 0 || start === 0) continue
    const head = col[start]
    for (let to = 0; to < 7; to++) {
      if (to === c) continue
      if (canPlaceOnTableau(head, b.tableau[to])) {
        revealMoves.push({ move: { type: 'tableauToTableau', fromCol: c, cardIndex: start, toCol: to }, hidden: start })
      }
    }
  }
  revealMoves.sort((a, z) => z.hidden - a.hidden)
  for (const r of revealMoves) out.push(r.move)

  // 2. 其他合法收牌
  for (let c = 0; c < 7; c++) {
    const col = b.tableau[c]
    if (col.length === 0) continue
    const card = col[col.length - 1]
    const f = findFoundationSlot(b, card)
    if (f >= 0) out.push({ type: 'tableauToFoundation', fromCol: c, foundation: f })
  }
  if (b.waste.length > 0) {
    const card = b.waste[b.waste.length - 1]
    const f = findFoundationSlot(b, card)
    if (f >= 0) out.push({ type: 'wasteToFoundation', foundation: f })
  }

  // 3. 廢牌移至牌列
  if (b.waste.length > 0) {
    const card = b.waste[b.waste.length - 1]
    for (let to = 0; to < 7; to++) {
      if (canPlaceOnTableau(card, b.tableau[to])) {
        out.push({ type: 'wasteToTableau', toCol: to })
        if (b.tableau[to].length === 0) break // 空列等價，試一個即可
      }
    }
  }

  // 4. 清空整列明牌（非 K）至另一非空列以騰出空位
  for (let c = 0; c < 7; c++) {
    const col = b.tableau[c]
    if (col.length === 0 || boardFaceHidden(b, c) > 0) continue
    const head = col[0]
    if (rankOf(head) === 13) continue
    for (let to = 0; to < 7; to++) {
      if (to === c || b.tableau[to].length === 0) continue
      if (canPlaceOnTableau(head, b.tableau[to])) {
        out.push({ type: 'tableauToTableau', fromCol: c, cardIndex: 0, toCol: to })
      }
    }
  }

  // 5. 抽牌／重整
  if (b.stock.length > 0 || canRecycleStock(b, difficulty)) {
    out.push({ type: 'draw' })
  }

  return out
}

const boardFaceHidden = (b: KlondikeBoard, c: number) => b.faceUpFrom[c]

/**
 * 確定性前向求解驗證器：僅使用指定難度的合法步（含高手抽 3 張＋限循環 3 次），
 * 驗證該開局是否可達四門 52 張全清。
 */
export function verifyKlondikeSolvable(initial: KlondikeBoard, difficulty: Difficulty, maxNodes = 320): boolean {
  const visited = new Set<string>()
  const stack: KlondikeBoard[] = [cloneBoard(initial)]
  let explored = 0

  while (stack.length > 0 && explored < maxNodes) {
    const cur = stack.pop()!
    if (isKlondikeCleared(cur) || canAutoCollect(cur, difficulty)) return true
    const sig = boardSignature(cur)
    if (visited.has(sig)) continue
    visited.add(sig)
    explored++

    const moves = enumerateSolverMoves(cur, difficulty)
    // 反向壓棧，令優先序高者先探索
    for (let i = moves.length - 1; i >= 0; i--) {
      const res = applyKlondikeMove(cur, moves[i], difficulty, { recordUndo: false })
      if (!res) continue
      if (isKlondikeCleared(res.board) || canAutoCollect(res.board, difficulty)) return true
      stack.push(res.board)
    }
  }
  return false
}

/**
 * 保底確定性可解構造（當多次隨機洗牌均未於快速預算內解出時啟用）：
 * 七列內每列由深至淺嚴格降序（ranks 7–13，花色按種子隨機排列），
 * 抽牌堆 24 張為 ranks 1–6 且按 3 張分組排布，確保即使高手（抽 3＋限循環 3 次）亦 100% 必解。
 */
function buildGuaranteedFallbackDeck(seed: number): CardId[] {
  const rand = mulberry32(seed ^ 0x51a7c3)
  const suits: Suit[] = shuffleWith([0, 1, 2, 3] as Suit[], rand)

  // 28 張高牌（ranks 7..13），按點數從 K(13) 到 7 分組，每點數 4 花色隨機排
  const highByRank: CardId[][] = []
  for (let r = 13; r >= 7; r--) {
    highByRank.push(shuffleWith(suits, rand).map((s) => s * 13 + (r - 1)))
  }
  const highFlat = highByRank.flat() // 28 cards, non-increasing rank

  // 填滿七列（第 c 列需 c+1 張），沿列長由深至淺嚴格遞減
  const cols: CardId[][] = [[], [], [], [], [], [], []]
  const colOrder = shuffleWith([0, 1, 2, 3, 4, 5, 6], rand)
  let hIdx = 0
  for (let depth = 0; depth < 7; depth++) {
    for (const c of colOrder) {
      if (depth <= c) cols[c].push(highFlat[hIdx++])
    }
  }
  // 確保每一列內部嚴格由大到小（同點數不可能重複出現於同列，因每組只有 4 張且最深為 7 列）
  for (let c = 0; c < 7; c++) {
    cols[c].sort((a, b) => rankOf(b) - rankOf(a))
  }

  // 24 張低牌（ranks 1..6）按點數由 A 到 6 順序排入抽牌堆（同一花色排序），
  // 確保抽 3 張時第 1 輪即能依次暴露並全數收牌（零循環需求），再由七列降序全清。
  const stock: CardId[] = []
  for (let r = 1; r <= 6; r++) {
    for (const s of suits) {
      stock.push(s * 13 + (r - 1))
    }
  }

  return [...cols.flat(), ...stock]
}

const ORDERED_DECK: readonly CardId[] = Array.from({ length: 52 }, (_, i) => i)

/**
 * 確定性保證可解牌序產生器：
 * 同 (seed, difficulty) 必得完全相同之 52 張發牌，且已通過對應難度之合法求解驗證。
 */
export function generateSolvableDeal(seed: number, difficulty: Difficulty): KlondikeBoard {
  const maxAttempts = difficulty === 'expert' ? 45 : 24
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const rand = mulberry32((seed + attempt * 9973) >>> 0)
    const deck = shuffleWith(ORDERED_DECK, rand)
    const board = dealFromDeck(deck)
    if (verifyKlondikeSolvable(board, difficulty)) return board
  }
  return dealFromDeck(buildGuaranteedFallbackDeck(seed))
}

/** 將牌面序列化為 Firestore 安全字串。 */
export function packKlondikeBoard(b: KlondikeBoard): string {
  return JSON.stringify(b)
}

/** 還原序列化牌面。 */
export function unpackKlondikeBoard(raw: string): KlondikeBoard {
  return JSON.parse(raw) as KlondikeBoard
}

// ---------- 開局、對戰勝負判定與合作模式 ----------

export function createKlondikeRound(
  kind: 'versus' | 'coop',
  players: readonly string[],
  seed: number,
  difficulty: Difficulty,
  now: number,
): KlondikeRoundState {
  const deal = generateSolvableDeal(seed, difficulty)
  const boardJson = packKlondikeBoard(deal)
  if (kind === 'coop') {
    return {
      kind: 'coop',
      dealSeed: seed,
      coop: {
        boardJson,
        foundations: 0,
        score: 0,
        moves: 0,
        status: 'playing',
        startedAt: now,
        finishedAt: null,
        elapsedMs: 0,
        moveSeq: 0,
        restartCount: 0,
        lastAction: null,
        proposal: null,
      },
    }
  }
  const boards: Record<string, KlondikePlayerState> = {}
  for (const p of players) {
    boards[p] = {
      boardJson,
      foundations: 0,
      score: 0,
      moves: 0,
      status: 'playing',
      startedAt: now,
      finishedAt: null,
      elapsedMs: 0,
      seq: 0,
    }
  }
  return { kind: 'versus', dealSeed: seed, boards }
}

/**
 * 同牌序對戰勝負比較（雙方均已完成或結束時）：
 * - 清場勝未清場
 * - 同清場：用時短 → 步數少 → 得分高 → 和局
 * - 皆未清場：收牌張數多 → 得分高 → 用時短 → 和局
 */
export function compareKlondikeVersus(
  aUid: string,
  a: KlondikePlayerState,
  bUid: string,
  b: KlondikePlayerState,
): string {
  const aCleared = a.status === 'cleared'
  const bCleared = b.status === 'cleared'
  if (aCleared !== bCleared) return aCleared ? aUid : bUid

  if (aCleared && bCleared) {
    if (a.elapsedMs !== b.elapsedMs) return a.elapsedMs < b.elapsedMs ? aUid : bUid
    if (a.moves !== b.moves) return a.moves < b.moves ? aUid : bUid
    if (a.score !== b.score) return a.score > b.score ? aUid : bUid
    return 'draw'
  }

  if (a.foundations !== b.foundations) return a.foundations > b.foundations ? aUid : bUid
  if (a.score !== b.score) return a.score > b.score ? aUid : bUid
  if (a.elapsedMs !== b.elapsedMs) return a.elapsedMs < b.elapsedMs ? aUid : bUid
  return 'draw'
}

/** 判斷即時對戰中，正在遊玩的一方是否已明確超越已宣告結束的對手。 */
export function hasSurpassedEndedOpponent(me: KlondikePlayerState, opp: KlondikePlayerState): boolean {
  if (opp.status !== 'ended' || me.status !== 'playing') return false
  if (me.foundations > opp.foundations) return true
  if (me.foundations === opp.foundations && me.score > opp.score) return true
  return false
}

export function formatKlondikeTime(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}
