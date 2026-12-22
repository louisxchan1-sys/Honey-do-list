// 小遊戲：規則、賽制、難度、結算與戰績。全為純函數（不觸碰 Firestore），方便單元測試；gameTx.ts 負責讀寫。
import {
  CONNECT4_CONFIG, applyPopOut, canPopOut, connect4Spec, decodePopCell, dropRow, evaluatePopOutOutcome, findConnect4WinAt,
} from './connect4.ts'
import { DRAW_DIFFICULTY_CONFIG } from './draw.ts'
import { GOMOKU_CONFIG, checkForbidden, findGomokuWinLine, gomokuSize, type Difficulty } from './gomoku.ts'
import {
  applyKlondikeMove, compareKlondikeVersus, createKlondikeRound, foundationCount,
  generateSolvableDeal, isKlondikeCleared, packKlondikeBoard, unpackKlondikeBoard,
  type KlondikeMove, type KlondikeRoundState,
} from './klondike.ts'
import {
  applyMemoryClearPeek, applyMemoryFlip, applyMemoryPeekPick, applyMemoryStepTimeout, createMemoryState,
  type MemoryState,
} from './memory.ts'

export type { Difficulty } from './gomoku.ts'
export type GameId = 'gomoku' | 'connect4' | 'cattap' | 'memory' | 'pinball' | 'numrace' | 'klondike' | 'draw'
export type Mode = 'live' | 'async'
export type BestOf = 1 | 3 | 5
/** 一局或一場的結果：勝方 uid，或 'draw'。 */
export type Outcome = string

export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'standard', 'expert']

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: '輕鬆',
  standard: '標準',
  expert: '高手',
}

interface GameInfo {
  name: string
  blurb: string
  /** 是否支援非同步（回合制存檔）。 */
  async: boolean
  /** 輪流落子（有先後手）；否則各自計分或即時同台對戰。 */
  turn: boolean
  /** 雙方比分時：分數高或低者勝。 */
  better: 'high' | 'low'
  /** 同台即時對打（如彈球 2.0）。 */
  headToHead?: true
  coop?: true
}

export const GAMES: Record<GameId, GameInfo> = {
  gomoku: { name: '五子棋', blurb: '先連五子', async: true, turn: true, better: 'high' },
  connect4: { name: '四連棋', blurb: '重力連四子', async: true, turn: true, better: 'high' },
  cattap: { name: '貓咪快手', blurb: '30 秒祭典連擊', async: false, turn: false, better: 'high' },
  memory: { name: '記憶翻牌', blurb: '同牌組比快', async: true, turn: false, better: 'low' },
  pinball: { name: '貓咪彈球', blurb: '同台上下對打', async: false, turn: false, better: 'high', headToHead: true },
  numrace: { name: '數字競速', blurb: '十題心算比快', async: true, turn: false, better: 'low' },
  klondike: { name: '紙牌接龍', blurb: '同牌序對戰／合作清牌', async: true, turn: false, better: 'high' },
  draw: { name: '你畫我猜', blurb: '合作衝高分', async: true, turn: false, better: 'high', coop: true },
}

export const VERSUS: GameId[] = ['gomoku', 'connect4', 'cattap', 'memory', 'pinball', 'numrace', 'klondike']
export const canPlay = (g: GameId, mode: Mode) => mode === 'live' || GAMES[g].async
/** 對戰抽籤池：與所選模式相容的對戰遊戲（你畫我猜屬合作，不入池）。 */
export const drawPool = (mode: Mode) => VERSUS.filter((g) => canPlay(g, mode))

export const ASYNC_LIMIT_MS = 48 * 3600 * 1000
export const DISCONNECT_MS = 60_000
export const MOVE_MS = 15_000
export const COOP_ROUNDS = 5

/** 指定或隨機單款預設「單局快玩」（1），綜合賽預設三局兩勝（3）。 */
export const defaultBestOf = (choice: GameChoice | 'draw'): BestOf => (choice === 'mixed' ? 3 : 1)

/** 各遊戲於不同難度的簡明規則摘要（僅於開局設定顯示影響玩法的關鍵差異）。 */
export function difficultyRuleSummary(choice: GameChoice | 'draw', d: Difficulty): string {
  if (choice === 'gomoku') {
    return d === 'easy'
      ? '13×13 棋盤 · 活三／沖四提示 · 每方悔棋 1 次 · 25秒/步'
      : d === 'standard'
        ? '15×15 棋盤 · 四連警示 · 18秒/步'
        : '15×15 棋盤 · 連珠黑棋禁手（長連／四四／三三）· 12秒/步'
  }
  if (choice === 'connect4') {
    return d === 'easy'
      ? '7×6 棋架 · 三連危急提示 · 25秒/步'
      : d === 'standard'
        ? '7×6 棋架 · 無提示 · 15秒/步'
        : '8×7 棋架 · 底部彈出（Pop Out）· 12秒/步'
  }
  if (choice === 'cattap') {
    return d === 'easy'
      ? '慢節奏 · 無炸彈陷阱 · 同時 1–2 個目標'
      : d === 'standard'
        ? '中速 · 含睡貓炸彈與黃金罐頭 · 同時 2–3 個目標'
        : '高速 · 假動作閃避與多重炸彈 · 同時 3–4 個目標'
  }
  if (choice === 'pinball') {
    return d === 'easy'
      ? '寬擋板 · 緩速 · 開球附防漏護盾 · 輔助道具'
      : d === 'standard'
        ? '標準街機速與擋板 · 完整彈力蘑菇與強化道具'
        : '高速 · 窄擋板 · 無護盾 · 高頻多球與干擾道具'
  }
  if (choice === 'memory') {
    return d === 'easy'
      ? '4×3（12 張）· 無功能卡 · 連對 Combo ×2–×4'
      : d === 'standard'
        ? '4×4（16 張）· 貓眼透視功能卡 · 連對搶分'
        : '5×4（20 張）· 貓眼透視＋搗蛋換位 · 12秒/步'
  }
  if (choice === 'numrace') {
    return d === 'easy'
      ? '1–16 順序大格 · 高對比 · 錯按罰 1.5 秒'
      : d === 'standard'
        ? '1–25 順序 · 色彩干擾與律動 · 錯按罰 2 秒'
        : '1–25 三段變體（逆序／雙色奇偶／心算目標）· 錯按罰 2.5 秒'
  }
  if (choice === 'klondike') {
    return d === 'easy'
      ? '抽 1 張 · 無限循環 · 無限悔牌 · 含提示 · 保證可解'
      : d === 'standard'
        ? '抽 1 張 · 無限循環 · 每局最多 3 次悔牌 · 無提示 · 保證可解'
        : '抽 3 張 · 限循環 3 次 · 無悔牌 · 無提示 · 保證可解'
  }
  if (choice === 'draw') return DRAW_DIFFICULTY_CONFIG[d].label
  if (choice === 'mixed') return `綜合賽三款遊戲共用「${DIFFICULTY_LABEL[d]}」難度`
  if (choice === 'random') return `抽出之遊戲將以「${DIFFICULTY_LABEL[d]}」難度開局`
  return ''
}

// ---------- 隨機（同一種子 = 兩部裝置同一題） ----------

export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function shuffle<T>(list: readonly T[], rand: () => number): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export type GameChoice = GameId | 'random' | 'mixed'

/** 指定、隨機一款、或綜合賽（抽三款不重複）。 */
export function pickGames(choice: GameChoice, mode: Mode, rand: () => number): GameId[] {
  const pool = drawPool(mode)
  if (choice === 'random') return [pool[Math.floor(rand() * pool.length)]]
  if (choice === 'mixed') return shuffle(pool, rand).slice(0, 3)
  if (GAMES[choice].coop || !canPlay(choice, mode)) throw new Error(`${choice} 不支援${mode}`)
  return [choice]
}

// ---------- 棋盤規格（支援難度與舊 v1 兼容） ----------

export const BOARD: Partial<Record<GameId, { w: number; h: number; need: number }>> = {
  gomoku: { w: 13, h: 13, need: 5 },
  connect4: { w: 7, h: 6, need: 4 },
}

export function boardSpec(game: GameId, difficulty: Difficulty = 'standard', existingBoard?: string): { w: number; h: number; need: number } | null {
  if (game === 'gomoku') {
    const s = gomokuSize(difficulty, existingBoard)
    return { w: s, h: s, need: 5 }
  }
  if (game === 'connect4') {
    const c = connect4Spec(difficulty, existingBoard)
    return { w: c.w, h: c.h, need: c.need }
  }
  return null
}

export function moveLimitMs(game: GameId, difficulty: Difficulty = 'standard'): number {
  if (game === 'gomoku') return GOMOKU_CONFIG[difficulty].moveMs
  if (game === 'connect4') return CONNECT4_CONFIG[difficulty].moveMs
  return MOVE_MS
}

/** idx 那一子是否連成 need 子（橫、直、兩條斜）。 */
export function lineWin(board: string, w: number, h: number, idx: number, need: number) {
  const c = board[idx]
  if (!c || c === '.') return false
  const x0 = idx % w
  const y0 = Math.floor(idx / w)
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    let n = 1
    for (const s of [1, -1]) {
      let x = x0 + dx * s
      let y = y0 + dy * s
      while (x >= 0 && x < w && y >= 0 && y < h && board[y * w + x] === c) {
        n++
        x += dx * s
        y += dy * s
      }
    }
    if (n >= need) return true
  }
  return false
}

/** 四連棋：棋子落到該欄最低空位；整欄已滿則回傳 -1。 */
export function dropIndex(board: string, w: number, h: number, col: number) {
  const y = dropRow(board, w, h, col)
  return y < 0 ? -1 : y * w + col
}

/** 超時代落：隨機選一個合法位置（五子棋高手黑棋會避開禁手格；四連棋回傳欄號）。 */
export function randomMove(
  game: GameId,
  board: string,
  rand: () => number,
  difficulty: Difficulty = 'standard',
  blackChar?: string,
) {
  const spec = boardSpec(game, difficulty, board)!
  if (game === 'connect4') {
    const cols = Array.from({ length: spec.w }, (_, c) => c).filter((c) => dropIndex(board, spec.w, spec.h, c) >= 0)
    return cols[Math.floor(rand() * cols.length)]
  }
  const empty = [...board].flatMap((c, i) => (c === '.' ? [i] : []))
  if (game === 'gomoku' && difficulty === 'expert' && blackChar) {
    const legal = empty.filter((i) => checkForbidden(board, spec.w, i, blackChar) === null)
    if (legal.length > 0) return legal[Math.floor(rand() * legal.length)]
  }
  return empty[Math.floor(rand() * empty.length)]
}

// ---------- 一場比賽 ----------

export type Stake = { kind: 'none' } | { kind: 'text'; text: string } | { kind: 'wheel'; options: string[] }
export type Status = 'pending' | 'active' | 'done' | 'void' | 'cancelled'
export type EndReason = 'normal' | 'forfeit' | 'expired' | 'cancelled'

export interface UndoRequest {
  by: string
  at: number
}

export interface Connect4LastAction {
  type: 'drop' | 'pop'
  col: number
  row: number
  by: string
}

export interface Round {
  game: GameId
  /** 輪流制先手；null = 未定（決勝局待上局輸家選擇）。 */
  first: string | null
  pickBy: string | null
  turn: string | null
  board: string
  last: number
  /** 這一步何時開始（ms）。 */
  moveAt: number
  scores: Record<string, number>
  winner: Outcome | null
  /** 棋盤落子紀錄（用於悔棋、總手數與關鍵手顯示）。 */
  moves?: number[]
  /** 勝利連線格座標。 */
  winLine?: number[]
  /** 輕鬆五子棋：各玩家已用悔棋次數。 */
  undoUsed?: Record<string, number>
  /** 待對方確認的悔棋請求。 */
  undoReq?: UndoRequest | null
  /** 四連棋最近一次動作（用於重力下墜或底部彈出動畫）。 */
  lastAction?: Connect4LastAction | null
  /** 結算亮點數據（如最高連擊、黃金罐頭數等）。 */
  meta?: Record<string, Record<string, number>>
  /** 記憶翻牌 2.0 輪流搶分狀態（支援即時與非同步回合制）。 */
  mem?: MemoryState
  /** 雙人紙牌接龍狀態（支援同牌序對戰與共用一局合作清牌）。 */
  klondike?: KlondikeRoundState
  // 你畫我猜
  drawer?: string
  word?: string
  strokes?: string
  guess?: string
  points?: number
}

export interface Match {
  id: string
  kind: 'versus' | 'coop'
  games: GameId[]
  mode: Mode
  bestOf: number
  /** 共用難度；舊 v1 紀錄可能缺省，讀取時以 matchDifficulty() 安全降級為 'standard'。 */
  difficulty?: Difficulty
  /** [發起人, 對方] */
  players: string[]
  createdBy: string
  stake: Stake
  /** 已同意目前彩頭的成員；改彩頭會重設。 */
  accepted: string[]
  status: Status
  seed: number
  round: number
  rounds: Record<string, Round>
  /** 非同步：輪到該刻（ms），48 小時由此起計。 */
  turnAt: number | null
  cancelVotes: string[]
  winner: Outcome | null
  endReason: EndReason | null
  endedAt: number | null
  /** 輸家需執行的彩頭（轉盤結果由種子決定，重算一致）。 */
  stakeResult: string | null
  /** 你畫我猜：共同得分。 */
  score: number
}

export type MatchPatch = Partial<Pick<Match,
  'stake' | 'accepted' | 'status' | 'round' | 'rounds' | 'turnAt' | 'cancelVotes' | 'winner' | 'endReason' | 'endedAt' | 'stakeResult' | 'score'>>

export const rk = (i: number) => `r${i}`
export const current = (m: Pick<Match, 'rounds' | 'round'>) => m.rounds[rk(m.round)] as Round | undefined
export const other = (m: Pick<Match, 'players'>, uid: string) => m.players.find((p) => p !== uid) ?? ''
export const need = (bestOf: number) => Math.floor(bestOf / 2) + 1
export const matchTitle = (m: Pick<Match, 'games' | 'kind'>) =>
  m.kind === 'coop'
    ? (m.games[0] === 'klondike' ? '紙牌接龍（合作）' : GAMES.draw.name)
    : m.games.length > 1 ? '綜合賽' : GAMES[m.games[0]].name

/** 安全讀取難度（舊版 v1 文件無 difficulty 欄位時降級為 standard）。 */
export function matchDifficulty(m: Pick<Match, 'difficulty'>): Difficulty {
  return m.difficulty === 'easy' || m.difficulty === 'expert' || m.difficulty === 'standard' ? m.difficulty : 'standard'
}

/** 賽制顯示標籤（向下兼容舊紀錄）。 */
export function formatLabel(m: Pick<Match, 'kind' | 'bestOf' | 'games'>): string {
  if (m.kind === 'coop') return m.games[0] === 'klondike' ? '共用一局合作' : `合作 ${COOP_ROUNDS} 題`
  if (m.bestOf === 1) return m.games[0] === 'klondike' ? '同牌序單局' : '單局'
  if (m.games.length > 1) return `綜合 ${m.bestOf} 局`
  return `${m.bestOf} 局 ${need(m.bestOf)} 勝`
}

/** 已完成的局（不計進行中一局）。 */
export function roundWinners(m: Pick<Match, 'rounds' | 'round'>) {
  const out: Outcome[] = []
  for (let i = 0; i <= m.round; i++) {
    const w = m.rounds[rk(i)]?.winner
    if (w) out.push(w)
  }
  return out
}

export function tally(winners: Outcome[], players: string[]) {
  const t: Record<string, number> = Object.fromEntries(players.map((p) => [p, 0]))
  for (const w of winners) if (w in t) t[w]++
  return t
}

/** 單局／三局兩勝／五局三勝：達門檻提早完結；打滿仍同勝局 = 和。未完回傳 null。 */
export function outcome(winners: Outcome[], bestOf: number, players: string[]): Outcome | null {
  const t = tally(winners, players)
  for (const p of players) if (t[p] >= need(bestOf)) return p
  if (winners.length < bestOf) return null
  const [a, b] = players
  return t[a] > t[b] ? a : t[b] > t[a] ? b : 'draw'
}

export function scoreWinner(scores: Record<string, number>, players: string[], better: 'high' | 'low'): Outcome {
  const [a, b] = players
  if (scores[a] === scores[b]) return 'draw'
  return (scores[a] > scores[b]) === (better === 'high') ? a : b
}

/** 開第 i 局：輪流先手；決勝局（雙方各差一勝）由上局輸家選擇，上局和則照輪。 */
export function newRound(
  m: Pick<Match, 'kind' | 'games' | 'players' | 'bestOf' | 'difficulty'> & { seed?: number },
  i: number,
  winners: Outcome[],
  now: number,
): Round {
  const game = m.games[i % m.games.length]
  const diff = matchDifficulty(m)
  const base: Round = {
    game, first: null, pickBy: null, turn: null, board: '', last: -1, moveAt: now, scores: {}, winner: null,
  }
  if (game === 'klondike') {
    const dealSeed = ((m.seed ?? 1) + i * 7919) >>> 0
    return { ...base, klondike: createKlondikeRound(m.kind, m.players, dealSeed, diff, now) }
  }
  if (m.kind === 'coop') return { ...base, drawer: m.players[i % 2] }
  const spec = boardSpec(game, diff)
  if (!spec) return base
  const board = '.'.repeat(spec.w * spec.h)
  const extra = { moves: [], undoUsed: {}, undoReq: null, lastAction: null }
  const t = tally(winners, m.players)
  const prev = winners[i - 1]
  if (i > 0 && prev && prev !== 'draw' && m.players.every((p) => t[p] === need(m.bestOf) - 1)) {
    return { ...base, ...extra, board, pickBy: other(m, prev) }
  }
  const first = m.players[i % 2]
  return { ...base, ...extra, board, first, turn: first }
}

export function stakeText(stake: Stake, seed: number): string | null {
  if (stake.kind === 'none') return null
  if (stake.kind === 'text') return stake.text
  return stake.options[Math.floor(rng(seed ^ 0x5eed)() * stake.options.length)]
}

/** 完場。僅正常分出勝負才派彩頭；斷線判負記戰績不派彩頭；逾期／取消作廢。 */
export function end(m: Pick<Match, 'stake' | 'seed'>, winner: Outcome | null, reason: EndReason, now: number): MatchPatch {
  return {
    status: reason === 'expired' ? 'void' : reason === 'cancelled' ? 'cancelled' : 'done',
    winner,
    endReason: reason,
    endedAt: now,
    turnAt: null,
    stakeResult: reason === 'normal' && winner && winner !== 'draw' ? stakeText(m.stake, m.seed) : null,
  }
}

function finishRound(m: Match, round: Round, winner: Outcome, now: number): MatchPatch {
  const rounds = { ...m.rounds, [rk(m.round)]: { ...round, winner, turn: null, undoReq: null } }
  const winners = roundWinners({ rounds, round: m.round })
  const res = outcome(winners, m.bestOf, m.players)
  if (res !== null) return { rounds, ...end(m, res, 'normal', now) }
  const next = m.round + 1
  rounds[rk(next)] = newRound(m, next, winners, now)
  return { rounds, round: next, turnAt: now }
}

const live = (m: Match) => m.status === 'active'

export function validStake(s: Stake) {
  if (s.kind === 'none') return true
  if (s.kind === 'text') return s.text.trim().length > 0 && s.text.length <= 60
  return s.options.length >= 2 && s.options.length <= 8 && s.options.every((o) => o.trim().length > 0 && o.length <= 30)
}

/** 開局前改彩頭：之前同意作廢，需對方重新確認。 */
export function editStake(m: Match, me: string, stake: Stake): MatchPatch | null {
  if (m.status !== 'pending' || m.kind === 'coop' || !validStake(stake)) return null
  return { stake, accepted: [me] }
}

/** 同意目前彩頭；雙方均同意即開局，彩頭與難度鎖定。 */
export function accept(m: Match, me: string, now: number, seen: Stake = m.stake): MatchPatch | null {
  if (seen.kind !== m.stake.kind) return null
  if (seen.kind === 'text' && m.stake.kind === 'text' && seen.text !== m.stake.text) return null
  if (seen.kind === 'wheel' && m.stake.kind === 'wheel' && JSON.stringify(seen.options) !== JSON.stringify(m.stake.options)) return null
  if (m.status !== 'pending' || m.accepted.includes(me) || !m.players.includes(me)) return null
  const accepted = [...m.accepted, me]
  if (!m.players.every((p) => accepted.includes(p))) return { accepted }
  return { accepted, status: 'active', round: 0, rounds: { r0: newRound(m, 0, [], now) }, turnAt: now }
}

/** 未開局：任一方收回／拒絕。開局後：雙方均點選才取消。 */
export function voteCancel(m: Match, me: string, now: number): MatchPatch | null {
  if (m.status === 'pending') return end(m, null, 'cancelled', now)
  if (!live(m) || m.cancelVotes.includes(me)) return null
  const cancelVotes = [...m.cancelVotes, me]
  return m.players.every((p) => cancelVotes.includes(p)) ? { cancelVotes, ...end(m, null, 'cancelled', now) } : { cancelVotes }
}

export function pickFirst(m: Match, me: string, first: string, now: number): MatchPatch | null {
  const r = current(m)
  if (!live(m) || !r || r.pickBy !== me || !m.players.includes(first)) return null
  return { rounds: { ...m.rounds, [rk(m.round)]: { ...r, first, turn: first, pickBy: null, moveAt: now } }, turnAt: now }
}

/** 該局五子棋先手黑棋的棋盤字元（'a' 或 'b'）。 */
export function blackMarkOf(m: Pick<Match, 'players'>, r: Pick<Round, 'first'>): 'a' | 'b' {
  return (r.first ?? m.players[0]) === m.players[0] ? 'a' : 'b'
}

/**
 * 輪流落子。
 * - 五子棋：cell 為棋盤格 index；高手黑棋套用連珠禁手判定（長連／四四／三三禁止落子）。
 * - 四連棋：cell >= 0 為欄號投子；cell < 0 為高手 Pop Out 底部彈出（decodePopCell(cell) 為欄號）。
 */
export function move(m: Match, me: string, cell: number, now: number): MatchPatch | null {
  const r = current(m)
  const diff = matchDifficulty(m)
  const spec = r && boardSpec(r.game, diff, r.board)
  if (!live(m) || !r || !spec || r.turn !== me || r.winner) return null
  if (r.undoReq) return null // 待處理悔棋請求期間暫停落子

  const mark: 'a' | 'b' = me === m.players[0] ? 'a' : 'b'

  if (r.game === 'connect4') {
    const c4cfg = connect4Spec(diff, r.board)
    // 高手 Pop Out 底部彈出
    if (cell < 0) {
      if (!c4cfg.popOut) return null
      const col = decodePopCell(cell)
      if (!canPopOut(r.board, spec.w, spec.h, col, mark)) return null
      const board = applyPopOut(r.board, spec.w, spec.h, col)
      const moves = [...(r.moves ?? []), cell]
      const { winnerMark, winLine } = evaluatePopOutOutcome(board, spec.w, spec.h, mark)
      const next: Round = {
        ...r,
        board,
        last: (spec.h - 1) * spec.w + col,
        lastAction: { type: 'pop', col, row: spec.h - 1, by: me },
        moves,
        turn: other(m, me),
        moveAt: now,
        ...(winLine ? { winLine } : {}),
      }
      if (winnerMark) {
        const winnerUid = winnerMark === 'a' ? m.players[0] : m.players[1]
        return finishRound(m, next, winnerUid, now)
      }
      return { rounds: { ...m.rounds, [rk(m.round)]: next }, turnAt: now }
    }

    // 正常頂部投子
    const row = dropRow(r.board, spec.w, spec.h, cell)
    if (row < 0) return null
    const idx = row * spec.w + cell
    const board = r.board.slice(0, idx) + mark + r.board.slice(idx + 1)
    const moves = [...(r.moves ?? []), idx]
    const winLine = findConnect4WinAt(board, spec.w, spec.h, idx, spec.need)
    const next: Round = {
      ...r,
      board,
      last: idx,
      lastAction: { type: 'drop', col: cell, row, by: me },
      moves,
      turn: other(m, me),
      moveAt: now,
      ...(winLine ? { winLine } : {}),
    }
    if (winLine) return finishRound(m, next, me, now)
    if (!board.includes('.')) return finishRound(m, next, 'draw', now)
    return { rounds: { ...m.rounds, [rk(m.round)]: next }, turnAt: now }
  }

  // 五子棋
  if (cell < 0 || cell >= r.board.length || r.board[cell] !== '.') return null
  const blackMark = blackMarkOf(m, r)
  const isExpertBlack = diff === 'expert' && mark === blackMark
  if (isExpertBlack && checkForbidden(r.board, spec.w, cell, blackMark) !== null) return null

  const board = r.board.slice(0, cell) + mark + r.board.slice(cell + 1)
  const moves = [...(r.moves ?? []), cell]
  const winLine = findGomokuWinLine(board, spec.w, cell, isExpertBlack)
  const next: Round = {
    ...r,
    board,
    last: cell,
    moves,
    turn: other(m, me),
    moveAt: now,
    ...(winLine ? { winLine } : {}),
  }
  if (winLine) return finishRound(m, next, me, now)
  if (!board.includes('.')) return finishRound(m, next, 'draw', now)
  return { rounds: { ...m.rounds, [rk(m.round)]: next }, turnAt: now }
}

/**
 * 五子棋輕鬆模式：請求悔棋（每局每方限 1 次，須對方同意，即時與非同步均支援）。
 * 可於自己剛落完子（輪到對方）時請求退回 1 手，或輪到自己且至少已走 2 手時請求退回 2 手至自己回合。
 */
export function requestUndo(m: Match, me: string, now: number): MatchPatch | null {
  const r = current(m)
  const diff = matchDifficulty(m)
  if (!live(m) || !r || r.game !== 'gomoku' || r.winner || !m.players.includes(me)) return null
  if (GOMOKU_CONFIG[diff].undoLimit <= 0) return null
  if (r.undoReq) return null
  const used = r.undoUsed?.[me] ?? 0
  if (used >= GOMOKU_CONFIG[diff].undoLimit) return null
  const moves = r.moves ?? []
  const needMoves = r.turn === me ? 2 : 1
  if (moves.length < needMoves) return null
  return {
    rounds: { ...m.rounds, [rk(m.round)]: { ...r, undoReq: { by: me, at: now } } },
    turnAt: now,
  }
}

/** 回應對方的悔棋請求：allow=true 則退回至請求方重新落子並扣減其 1 次額度；false 則駁回並繼續原回合。 */
export function respondUndo(m: Match, me: string, allow: boolean, now: number): MatchPatch | null {
  const r = current(m)
  if (!live(m) || !r || r.game !== 'gomoku' || r.winner || !r.undoReq) return null
  if (r.undoReq.by === me || !m.players.includes(me)) return null
  const requester = r.undoReq.by
  if (!allow) {
    return {
      rounds: { ...m.rounds, [rk(m.round)]: { ...r, undoReq: null, moveAt: now } },
      turnAt: now,
    }
  }
  const moves = [...(r.moves ?? [])]
  const popCount = r.turn === requester ? 2 : 1
  if (moves.length < popCount) return null
  const cells = [...r.board]
  for (let i = 0; i < popCount; i++) {
    const idx = moves.pop()!
    if (idx >= 0 && idx < cells.length) cells[idx] = '.'
  }
  const last = moves.length ? moves[moves.length - 1] : -1
  const undoUsed = { ...(r.undoUsed ?? {}), [requester]: (r.undoUsed?.[requester] ?? 0) + 1 }
  return {
    rounds: {
      ...m.rounds,
      [rk(m.round)]: {
        ...r,
        board: cells.join(''),
        moves,
        last,
        turn: requester,
        undoReq: null,
        undoUsed,
        moveAt: now,
      },
    },
    turnAt: now,
  }
}

/** 同題比分：交分後不可修改；雙方交齊即結算該局。 */
export function submitScore(
  m: Match,
  me: string,
  score: number,
  now: number,
  meta?: Record<string, number>,
): MatchPatch | null {
  const r = current(m)
  if (!live(m) || !r || r.mem || r.game === 'klondike' || boardSpec(r.game, matchDifficulty(m), r.board) || GAMES[r.game].headToHead || m.kind === 'coop') return null
  if (me in r.scores || !m.players.includes(me)) return null
  const next: Round = {
    ...r,
    scores: { ...r.scores, [me]: score },
    ...(meta ? { meta: { ...(r.meta ?? {}), [me]: meta } } : {}),
  }
  if (!(other(m, me) in next.scores)) return { rounds: { ...m.rounds, [rk(m.round)]: next }, turnAt: now }
  return finishRound(m, next, scoreWinner(next.scores, m.players, GAMES[r.game].better), now)
}

/** 記憶翻牌 2.0：輪流翻牌搶分（對了續翻＋功能卡＋非同步續玩）。 */
function ensureMemoryState(m: Match, r: Round, now: number): MemoryState {
  if (r.mem) return r.mem
  const first = r.first ?? m.players[m.round % 2]
  return createMemoryState(m.seed + m.round, matchDifficulty(m), m.players, first, now)
}

export function memoryFlip(m: Match, me: string, idx: number, now: number): MatchPatch | null {
  const r = current(m)
  if (!live(m) || !r || r.game !== 'memory' || r.winner || !m.players.includes(me)) return null
  const baseMem = ensureMemoryState(m, r, now)
  const res = applyMemoryFlip(baseMem, me, idx, m.players, matchDifficulty(m), m.seed + m.round, now)
  if (!res) return null
  const meta: Record<string, Record<string, number>> = Object.fromEntries(
    m.players.map((p) => [
      p,
      {
        maxCombo: res.state.maxCombo[p] ?? 0,
        pairs: res.state.pairs[p] ?? 0,
        specials: res.state.specialsUsed[p] ?? 0,
      },
    ]),
  )
  const next: Round = {
    ...r,
    first: r.first ?? m.players[m.round % 2],
    turn: res.state.turn,
    moveAt: now,
    scores: res.state.scores,
    mem: res.state,
    meta,
  }
  if (res.done) {
    return finishRound(m, next, scoreWinner(res.state.scores, m.players, 'high'), now)
  }
  return { rounds: { ...m.rounds, [rk(m.round)]: next }, turnAt: now }
}

/** 記憶翻牌 2.0：貓眼透視選擇目標牌。 */
export function memoryPeekPick(m: Match, me: string, idx: number, now: number): MatchPatch | null {
  const r = current(m)
  if (!live(m) || !r || r.game !== 'memory' || r.winner || !r.mem) return null
  const mem = applyMemoryPeekPick(r.mem, me, idx, now)
  if (!mem) return null
  const next: Round = { ...r, mem, moveAt: now }
  return { rounds: { ...m.rounds, [rk(m.round)]: next }, turnAt: now }
}

/** 記憶翻牌 2.0：略過或關閉貓眼透視。 */
export function memoryClearPeek(m: Match, me: string, now: number): MatchPatch | null {
  const r = current(m)
  if (!live(m) || !r || r.game !== 'memory' || r.winner || !r.mem) return null
  const mem = applyMemoryClearPeek(r.mem, me, now)
  if (!mem) return null
  const next: Round = { ...r, mem, moveAt: now }
  return { rounds: { ...m.rounds, [rk(m.round)]: next }, turnAt: now }
}

/** 記憶翻牌 2.0（高手限時）：每步倒數超時自動交棒。 */
export function memoryStepTimeout(m: Match, me: string, now: number): MatchPatch | null {
  const r = current(m)
  if (!live(m) || !r || r.game !== 'memory' || r.winner || !m.players.includes(me)) return null
  const baseMem = ensureMemoryState(m, r, now)
  const mem = applyMemoryStepTimeout(baseMem, m.players, matchDifficulty(m), now)
  if (!mem) return null
  const next: Round = { ...r, first: r.first ?? m.players[m.round % 2], turn: mem.turn, moveAt: now, mem }
  return { rounds: { ...m.rounds, [rk(m.round)]: next }, turnAt: now }
}

/** 即時同台對打（如貓咪彈球 2.0）：一次寫入雙方入球比分並原子結算（已完局則忽略）。 */
export function submitHeadToHeadResult(
  m: Match,
  me: string,
  scores: Record<string, number>,
  now: number,
  meta?: Record<string, number>,
): MatchPatch | null {
  const r = current(m)
  if (!live(m) || !r || !GAMES[r.game].headToHead || r.winner || !m.players.includes(me)) return null
  if (!m.players.every((p) => typeof scores[p] === 'number')) return null
  const next: Round = {
    ...r,
    scores: { [m.players[0]]: scores[m.players[0]], [m.players[1]]: scores[m.players[1]] },
    ...(meta ? { meta: { ...(r.meta ?? {}), match: meta } } : {}),
  }
  return finishRound(m, next, scoreWinner(next.scores, m.players, GAMES[r.game].better), now)
}

// ---------- 雙人紙牌接龍（同牌序對戰 ＋ 共用一局合作） ----------

function ensureKlondikeState(m: Match, r: Round, now: number): KlondikeRoundState {
  if (r.klondike) return r.klondike
  const dealSeed = ((m.seed ?? 1) + m.round * 7919) >>> 0
  return createKlondikeRound(m.kind, m.players, dealSeed, matchDifficulty(m), now)
}

/** 同牌序對戰：玩家於自己的牌枱執行一步（各自獨立持久化，即時清場即勝，非同步雙畢結算）。 */
export function klondikeVersusMove(m: Match, me: string, mv: KlondikeMove, now: number): MatchPatch | null {
  const r = current(m)
  if (!live(m) || m.kind !== 'versus' || !r || r.game !== 'klondike' || r.winner || !m.players.includes(me)) return null
  const kl = ensureKlondikeState(m, r, now)
  const myState = kl.boards?.[me]
  if (!myState || myState.status !== 'playing') return null

  const diff = matchDifficulty(m)
  const applied = applyKlondikeMove(unpackKlondikeBoard(myState.boardJson), mv, diff)
  if (!applied) return null

  const fnd = foundationCount(applied.board)
  const cleared = isKlondikeCleared(applied.board)
  const elapsedMs = Math.max(myState.elapsedMs, Math.max(0, now - myState.startedAt))
  const nextMe = {
    ...myState,
    boardJson: packKlondikeBoard(applied.board),
    foundations: fnd,
    score: applied.board.score,
    moves: applied.board.moves,
    status: cleared ? ('cleared' as const) : ('playing' as const),
    finishedAt: cleared ? now : null,
    elapsedMs,
    seq: myState.seq + 1,
  }
  const boards = { ...kl.boards!, [me]: nextMe }
  const nextKl: KlondikeRoundState = { ...kl, boards }
  const nextRound: Round = {
    ...r,
    moveAt: now,
    scores: { ...r.scores, [me]: applied.board.score },
    meta: {
      ...(r.meta ?? {}),
      [me]: {
        foundations: fnd,
        moves: applied.board.moves,
        elapsedMs,
        cleared: cleared ? 1 : 0,
      },
    },
    klondike: nextKl,
  }

  if (cleared) {
    if (m.mode === 'live') {
      return finishRound(m, nextRound, me, now)
    }
    const opp = other(m, me)
    const oppState = boards[opp]
    if (oppState && oppState.status !== 'playing') {
      const winner = compareKlondikeVersus(m.players[0], boards[m.players[0]], m.players[1], boards[m.players[1]])
      return finishRound(m, nextRound, winner, now)
    }
  }

  return { rounds: { ...m.rounds, [rk(m.round)]: nextRound }, turnAt: now }
}

/** 同牌序對戰：卡局宣告結束本局（或即時局已超越對手後主動鎖定勝局）。 */
export function klondikeVersusEnd(m: Match, me: string, now: number): MatchPatch | null {
  const r = current(m)
  if (!live(m) || m.kind !== 'versus' || !r || r.game !== 'klondike' || r.winner || !m.players.includes(me)) return null
  const kl = ensureKlondikeState(m, r, now)
  const myState = kl.boards?.[me]
  if (!myState || myState.status !== 'playing') return null

  const elapsedMs = Math.max(myState.elapsedMs, Math.max(0, now - myState.startedAt))
  const nextMe = {
    ...myState,
    status: 'ended' as const,
    finishedAt: now,
    elapsedMs,
    seq: myState.seq + 1,
  }
  const boards = { ...kl.boards!, [me]: nextMe }
  const nextKl: KlondikeRoundState = { ...kl, boards }
  const nextRound: Round = {
    ...r,
    moveAt: now,
    scores: { ...r.scores, [me]: myState.score },
    meta: {
      ...(r.meta ?? {}),
      [me]: {
        foundations: myState.foundations,
        moves: myState.moves,
        elapsedMs,
        cleared: 0,
      },
    },
    klondike: nextKl,
  }

  const opp = other(m, me)
  const oppState = boards[opp]
  if (oppState && oppState.status !== 'playing') {
    const winner = compareKlondikeVersus(m.players[0], boards[m.players[0]], m.players[1], boards[m.players[1]])
    return finishRound(m, nextRound, winner, now)
  }

  return { rounds: { ...m.rounds, [rk(m.round)]: nextRound }, turnAt: now }
}

/** 共用一局合作：透過樂觀版本號 moveSeq 防並發覆蓋，收齊 52 張即合作通關。 */
export function klondikeCoopMove(
  m: Match,
  me: string,
  mv: KlondikeMove,
  expectedSeq: number,
  now: number,
): MatchPatch | null {
  const r = current(m)
  if (!live(m) || m.kind !== 'coop' || !r || r.game !== 'klondike' || !m.players.includes(me)) return null
  const kl = ensureKlondikeState(m, r, now)
  const coop = kl.coop
  if (!coop || coop.status !== 'playing') return null
  if (coop.moveSeq !== expectedSeq) return null

  const diff = matchDifficulty(m)
  const applied = applyKlondikeMove(unpackKlondikeBoard(coop.boardJson), mv, diff)
  if (!applied) return null

  const fnd = foundationCount(applied.board)
  const cleared = isKlondikeCleared(applied.board)
  const elapsedMs = Math.max(coop.elapsedMs, Math.max(0, now - coop.startedAt))
  const nextCoop = {
    ...coop,
    boardJson: packKlondikeBoard(applied.board),
    foundations: fnd,
    score: applied.board.score,
    moves: applied.board.moves,
    status: cleared ? ('cleared' as const) : ('playing' as const),
    finishedAt: cleared ? now : null,
    elapsedMs,
    moveSeq: coop.moveSeq + 1,
    lastAction: { by: me, desc: applied.desc, at: now },
    proposal: cleared ? null : coop.proposal,
  }
  const nextRound: Round = {
    ...r,
    moveAt: now,
    meta: {
      ...(r.meta ?? {}),
      coop: {
        foundations: fnd,
        moves: applied.board.moves,
        elapsedMs,
        cleared: cleared ? 1 : 0,
      },
    },
    klondike: { ...kl, coop: nextCoop },
  }
  const rounds = { ...m.rounds, [rk(m.round)]: nextRound }

  if (cleared) {
    return { rounds, score: applied.board.score, ...end(m, null, 'normal', now) }
  }
  return { rounds, score: applied.board.score, turnAt: now }
}

/** 共用一局合作：發起「提議重開新牌」或「結束本局」。 */
export function klondikeCoopPropose(
  m: Match,
  me: string,
  type: 'restart' | 'end',
  now: number,
): MatchPatch | null {
  const r = current(m)
  if (!live(m) || m.kind !== 'coop' || !r || r.game !== 'klondike' || !m.players.includes(me)) return null
  const kl = ensureKlondikeState(m, r, now)
  const coop = kl.coop
  if (!coop || coop.status !== 'playing' || coop.proposal) return null
  const nextCoop = { ...coop, proposal: { type, by: me, at: now } }
  return {
    rounds: { ...m.rounds, [rk(m.round)]: { ...r, moveAt: now, klondike: { ...kl, coop: nextCoop } } },
    turnAt: now,
  }
}

/** 共用一局合作：回應「提議重開新牌」或「結束本局」（同意須由對方確認，拒絕／撤回雙方皆可）。 */
export function klondikeCoopRespond(
  m: Match,
  me: string,
  agree: boolean,
  now: number,
): MatchPatch | null {
  const r = current(m)
  if (!live(m) || m.kind !== 'coop' || !r || r.game !== 'klondike' || !m.players.includes(me)) return null
  const kl = ensureKlondikeState(m, r, now)
  const coop = kl.coop
  if (!coop || coop.status !== 'playing' || !coop.proposal) return null

  if (!agree) {
    const nextCoop = { ...coop, proposal: null }
    return {
      rounds: { ...m.rounds, [rk(m.round)]: { ...r, moveAt: now, klondike: { ...kl, coop: nextCoop } } },
      turnAt: now,
    }
  }
  if (coop.proposal.by === me) return null

  if (coop.proposal.type === 'restart') {
    const nextRestart = coop.restartCount + 1
    const nextSeed = (kl.dealSeed + nextRestart * 1009) >>> 0
    const nextBoard = generateSolvableDeal(nextSeed, matchDifficulty(m))
    const nextCoop = {
      ...coop,
      boardJson: packKlondikeBoard(nextBoard),
      foundations: 0,
      score: 0,
      moves: 0,
      startedAt: now,
      finishedAt: null,
      elapsedMs: 0,
      moveSeq: coop.moveSeq + 1,
      restartCount: nextRestart,
      lastAction: { by: me, desc: '雙方同意重開新牌', at: now },
      proposal: null,
    }
    return {
      rounds: { ...m.rounds, [rk(m.round)]: { ...r, moveAt: now, klondike: { ...kl, dealSeed: nextSeed, coop: nextCoop } } },
      score: 0,
      turnAt: now,
    }
  }

  // 雙方同意結束本局
  const elapsedMs = Math.max(coop.elapsedMs, Math.max(0, now - coop.startedAt))
  const nextCoop = {
    ...coop,
    status: 'ended' as const,
    finishedAt: now,
    elapsedMs,
    moveSeq: coop.moveSeq + 1,
    lastAction: { by: me, desc: '雙方同意結束本局', at: now },
    proposal: null,
  }
  const nextRound: Round = {
    ...r,
    moveAt: now,
    meta: {
      ...(r.meta ?? {}),
      coop: {
        foundations: coop.foundations,
        moves: coop.moves,
        elapsedMs,
        cleared: 0,
      },
    },
    klondike: { ...kl, coop: nextCoop },
  }
  return {
    rounds: { ...m.rounds, [rk(m.round)]: nextRound },
    score: coop.score,
    ...end(m, null, 'normal', now),
  }
}

// ---------- 你畫我猜（合作） ----------

export const coopPoints = (correct: boolean, ms: number) => (correct ? 10 + Math.max(0, 10 - Math.floor(ms / 3000)) : 0)

export function submitDrawing(m: Match, me: string, word: string, strokes: string, now: number): MatchPatch | null {
  const r = current(m)
  if (!live(m) || m.kind !== 'coop' || !r || r.drawer !== me || r.strokes) return null
  return { rounds: { ...m.rounds, [rk(m.round)]: { ...r, word, strokes, moveAt: now } }, turnAt: now }
}

export function submitGuess(m: Match, me: string, guess: string, ms: number, now: number): MatchPatch | null {
  const r = current(m)
  if (!live(m) || m.kind !== 'coop' || !r || !r.strokes || r.drawer === me || r.guess !== undefined) return null
  const points = coopPoints(guess === r.word, ms)
  const rounds = { ...m.rounds, [rk(m.round)]: { ...r, guess, points } }
  const score = m.score + points
  if (m.round + 1 >= COOP_ROUNDS) return { rounds, score, ...end(m, null, 'normal', now) }
  const next = m.round + 1
  rounds[rk(next)] = newRound(m, next, [], now)
  return { rounds, score, round: next, turnAt: now }
}

/** 打亂字格：答案字元加干擾字，湊夠 8 格。 */
export function wordTiles(word: string, seed: number) {
  const rand = rng(seed)
  const chars = [...word]
  const decoys = shuffle([...DECOY_CHARS].filter((c) => !chars.includes(c)), rand).slice(0, Math.max(0, 8 - chars.length))
  return shuffle([...chars, ...decoys], rand)
}

const DECOY_CHARS = '天地日月山水火花草雲雨風人心手口目耳車船魚鳥貓狗書筆米飯茶糖'

export const BUILTIN_WORDS = [
  '貓咪', '雪糕', '眼鏡', '雨傘', '蛋糕', '電話', '飛機', '西瓜', '牙刷', '枕頭', '月亮', '太陽', '蝴蝶', '恐龍', '咖啡',
  '單車', '香蕉', '企鵝', '火車', '星星', '朱古力', '洗衣機', '沙發', '漢堡包', '彩虹', '音樂', '雪人', '鉛筆', '燈泡', '熊貓',
  '氣球', '房屋', '樹', '魚', '心', '手錶', '鎖匙', '杯麵', '珍珠奶茶', '摩天輪',
]

// ---------- 逾期／斷線 ----------

export const expired = (m: Pick<Match, 'status' | 'mode' | 'turnAt'>, now: number) =>
  m.status === 'active' && m.mode === 'async' && m.turnAt !== null && now - m.turnAt > ASYNC_LIMIT_MS

/** 雙方心跳採用伺服器時間，不受裝置時鐘影響。 */
export const disconnected = (myBeat: number, oppBeat: number) => myBeat - oppBeat > DISCONNECT_MS

/** 非同步逾期：整場作廢（不計勝負、不派彩頭）。 */
export const expire = (m: Match, now: number): MatchPatch | null => (expired(m, now) ? end(m, null, 'expired', now) : null)

/** 即時對戰：對方心跳停頓 60 秒即判我方勝；記戰績但不派彩頭。 */
export function forfeit(m: Match, me: string, myBeat: number, oppBeat: number, now: number): MatchPatch | null {
  if (!live(m) || m.mode !== 'live' || !m.players.includes(me) || !disconnected(myBeat, oppBeat)) return null
  return m.kind === 'coop' ? end(m, null, 'cancelled', now) : end(m, me, 'forfeit', now)
}

/** 輪到誰操作（首頁「未完成挑戰」）。 */
export function waitingOn(m: Match): string[] {
  if (m.status === 'pending') return m.players.filter((p) => !m.accepted.includes(p))
  const r = current(m)
  if (m.status !== 'active' || !r) return []
  if (r.undoReq) return [other(m, r.undoReq.by)]
  if (r.pickBy) return [r.pickBy]
  if (r.game === 'klondike' && r.klondike) {
    if (m.kind === 'coop' && r.klondike.coop) {
      if (r.klondike.coop.proposal) return [other(m, r.klondike.coop.proposal.by)]
      return r.klondike.coop.status === 'playing' ? m.players : []
    }
    if (r.klondike.boards) {
      return m.players.filter((p) => r.klondike!.boards![p]?.status === 'playing')
    }
  }
  if (m.kind === 'coop') return [r.strokes ? other(m, r.drawer!) : r.drawer!]
  if (GAMES[r.game].headToHead) return m.players
  if (r.turn) return [r.turn]
  return m.players.filter((p) => !(p in r.scores))
}

/** 輸家的彩頭待辦：固定 id，冪等不重複建立。 */
export function stakeTask(m: Match) {
  if (m.status !== 'done' || m.endReason !== 'normal' || !m.winner || m.winner === 'draw' || !m.stakeResult) return null
  return { id: `game_${m.id}`, assignee: other(m, m.winner), title: m.stakeResult, note: `🎮 ${matchTitle(m)}落敗彩頭` }
}

// ---------- 題目（同種子同題，供批次二遊戲使用） ----------

export function memoryDeck(seed: number) {
  return shuffle([0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3, 4, 5, 6, 7], rng(seed))
}

export interface NumQ { text: string; answer: number; choices: number[] }
export function numRace(seed: number, count = 10): NumQ[] {
  const rand = rng(seed)
  const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1))
  return Array.from({ length: count }, () => {
    const op = int(0, 2)
    const [a, b] = op === 2 ? [int(2, 12), int(2, 9)] : [int(10, 99), int(2, 49)]
    const answer = op === 0 ? a + b : op === 1 ? a - b : a * b
    const wrong = new Set<number>()
    while (wrong.size < 3) {
      const w = answer + (int(0, 1) ? 1 : -1) * int(1, 10)
      if (w !== answer) wrong.add(w)
    }
    return { text: `${a} ${'+−×'[op]} ${b}`, answer, choices: shuffle([answer, ...wrong], rand) }
  })
}

export interface Pop { at: number; cell: number; dog: boolean }
export const CATTAP_MS = 30_000
export function catTapPlan(seed: number): Pop[] {
  const rand = rng(seed)
  const pops: Pop[] = []
  for (let at = 600; at < CATTAP_MS - 600; at += 450 + Math.floor(rand() * 350)) {
    pops.push({ at, cell: Math.floor(rand() * 9), dog: rand() < 0.22 })
  }
  return pops
}

// ---------- 戰績（完全兼容 v1 與 v2 單局／多局紀錄） ----------

const done = (matches: Match[]) =>
  matches.filter((m) => m.kind === 'versus' && m.status === 'done' && m.winner).sort((a, b) => (a.endedAt ?? 0) - (b.endedAt ?? 0))

export interface PlayerStats { wins: number; losses: number; draws: number; rate: number; streak: number; best: number; stakesWon: number }

export function playerStats(matches: Match[], uid: string): PlayerStats {
  const s: PlayerStats = { wins: 0, losses: 0, draws: 0, rate: 0, streak: 0, best: 0, stakesWon: 0 }
  for (const m of done(matches)) {
    if (!m.players.includes(uid)) continue
    if (m.winner === uid) {
      s.wins++
      s.streak++
      s.best = Math.max(s.best, s.streak)
      if (m.stakeResult) s.stakesWon++
    } else {
      if (m.winner === 'draw') s.draws++
      else s.losses++
      s.streak = 0
    }
  }
  const n = s.wins + s.losses + s.draws
  s.rate = n ? Math.round((s.wins / n) * 100) : 0
  return s
}

/** 分項：每款遊戲各自勝局數。 */
export function perGame(matches: Match[]) {
  const out: Partial<Record<GameId, Record<string, number>>> = {}
  for (const m of done(matches)) {
    for (const r of Object.values(m.rounds ?? {})) {
      if (!r.winner) continue
      const g = (out[r.game] ??= {})
      g[r.winner] = (g[r.winner] ?? 0) + 1
    }
  }
  return out
}

export const coopBest = (matches: Match[]) =>
  Math.max(0, ...matches.filter((m) => m.kind === 'coop' && m.games[0] === 'draw' && m.status === 'done').map((m) => m.score))

export interface KlondikeCoopStats {
  clears: number
  bestTimeMs: number | null
  bestMoves: number | null
}

/** 雙人紙牌接龍合作統計：合作通關次數、最快通關時間、最少步數。 */
export function klondikeCoopStats(matches: Match[]): KlondikeCoopStats {
  let clears = 0
  let bestTimeMs: number | null = null
  let bestMoves: number | null = null
  for (const m of matches) {
    if (m.kind !== 'coop' || m.games[0] !== 'klondike' || m.status !== 'done') continue
    const coop = m.rounds?.r0?.klondike?.coop
    if (!coop || coop.status !== 'cleared') continue
    clears++
    if (bestTimeMs === null || coop.elapsedMs < bestTimeMs) bestTimeMs = coop.elapsedMs
    if (bestMoves === null || coop.moves < bestMoves) bestMoves = coop.moves
  }
  return { clears, bestTimeMs, bestMoves }
}

export function achievements(matches: Match[], uid: string) {
  const s = playerStats(matches, uid)
  const g = perGame(matches)
  return [
    { id: 'first', emoji: '🐾', title: '初嚐勝利', ok: s.wins >= 1 },
    { id: 'streak3', emoji: '🔥', title: '三連勝', ok: s.best >= 3 },
    { id: 'wins10', emoji: '👑', title: '十勝貓王', ok: s.wins >= 10 },
    { id: 'all', emoji: '🎯', title: '全能貓', ok: VERSUS.every((id) => (g[id]?.[uid] ?? 0) > 0) },
    { id: 'stakes5', emoji: '🎁', title: '彩頭收集家', ok: s.stakesWon >= 5 },
    { id: 'coop', emoji: '🎨', title: '默契拍檔', ok: coopBest(matches) >= 60 },
  ]
}

/** 月冠軍：該月勝場數最多；同分並列；無勝場不頒。month 0–11。 */
export function monthlyChampion(matches: Match[], year: number, month: number): string[] {
  const wins: Record<string, number> = {}
  for (const m of done(matches)) {
    const d = new Date(m.endedAt ?? 0)
    if (d.getFullYear() !== year || d.getMonth() !== month || m.winner === 'draw') continue
    wins[m.winner!] = (wins[m.winner!] ?? 0) + 1
  }
  const top = Math.max(0, ...Object.values(wins))
  return top ? Object.keys(wins).filter((u) => wins[u] === top).sort() : []
}
