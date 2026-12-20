// 小遊戲：規則、賽制、結算同戰績。全部係純函數（唔掂 Firestore），方便單元測試；gameTx.ts 負責讀寫。

export type GameId = 'gomoku' | 'connect4' | 'cattap' | 'memory' | 'pinball' | 'numrace' | 'draw'
export type Mode = 'live' | 'async'
/** 一局或一場嘅結果：勝方 uid，或者和局。 */
export type Outcome = string

interface GameInfo {
  name: string
  blurb: string
  /** 可唔可以非同步（回合制存檔）。 */
  async: boolean
  /** 輪流落子（有先後手）；否則兩人同題各自玩，比分數。 */
  turn: boolean
  /** 各自比分時：分數高定低嘅贏。 */
  better: 'high' | 'low'
  coop?: true
}

export const GAMES: Record<GameId, GameInfo> = {
  gomoku: { name: '五子棋', blurb: '13×13，先連五粒', async: true, turn: true, better: 'high' },
  connect4: { name: '四連棋', blurb: '跌落去，連四粒', async: true, turn: true, better: 'high' },
  cattap: { name: '貓咪快手', blurb: '30 秒拍貓，唔好拍狗', async: false, turn: false, better: 'high' },
  memory: { name: '記憶翻牌', blurb: '同一副牌，比快', async: true, turn: false, better: 'low' },
  pinball: { name: '貓咪彈球', blurb: '接住毛球撞魚', async: false, turn: false, better: 'high' },
  numrace: { name: '數字競速', blurb: '十條數，比快', async: true, turn: false, better: 'low' },
  draw: { name: '你畫我猜', blurb: '合作，一齊衝高分', async: true, turn: false, better: 'high', coop: true },
}

export const VERSUS: GameId[] = ['gomoku', 'connect4', 'cattap', 'memory', 'pinball', 'numrace']
export const canPlay = (g: GameId, mode: Mode) => mode === 'live' || GAMES[g].async
/** 對戰抽籤池：同所選模式相容嘅對戰遊戲（你畫我猜係合作，唔入池）。 */
export const drawPool = (mode: Mode) => VERSUS.filter((g) => canPlay(g, mode))

export const ASYNC_LIMIT_MS = 48 * 3600 * 1000
export const DISCONNECT_MS = 60_000
export const MOVE_MS = 15_000
export const COOP_ROUNDS = 5

// ---------- 隨機（同一種子 = 兩部機同一題） ----------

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

/** 指定、隨機一款、或綜合賽（抽三款唔重複）。 */
export function pickGames(choice: GameChoice, mode: Mode, rand: () => number): GameId[] {
  const pool = drawPool(mode)
  if (choice === 'random') return [pool[Math.floor(rand() * pool.length)]]
  if (choice === 'mixed') return shuffle(pool, rand).slice(0, 3)
  if (GAMES[choice].coop || !canPlay(choice, mode)) throw new Error(`${choice} 唔支援${mode}`)
  return [choice]
}

// ---------- 棋盤 ----------

export const BOARD: Partial<Record<GameId, { w: number; h: number; need: number }>> = {
  gomoku: { w: 13, h: 13, need: 5 },
  connect4: { w: 7, h: 6, need: 4 },
}

/** idx 嗰粒子有冇連成 need 粒（橫、直、兩條斜）。 */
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

/** 四連棋：粒子跌到嗰行最低嘅空位；成行滿咗就 -1。 */
export function dropIndex(board: string, w: number, h: number, col: number) {
  if (col < 0 || col >= w) return -1
  for (let y = h - 1; y >= 0; y--) if (board[y * w + col] === '.') return y * w + col
  return -1
}

/** 超時代落：隨機揀一個合法位（四連棋回傳行號）。 */
export function randomMove(game: GameId, board: string, rand: () => number) {
  const spec = BOARD[game]!
  const options = game === 'connect4'
    ? Array.from({ length: spec.w }, (_, c) => c).filter((c) => dropIndex(board, spec.w, spec.h, c) >= 0)
    : [...board].flatMap((c, i) => (c === '.' ? [i] : []))
  return options[Math.floor(rand() * options.length)]
}

// ---------- 一場比賽 ----------

export type Stake = { kind: 'none' } | { kind: 'text'; text: string } | { kind: 'wheel'; options: string[] }
export type Status = 'pending' | 'active' | 'done' | 'void' | 'cancelled'
export type EndReason = 'normal' | 'forfeit' | 'expired' | 'cancelled'

export interface Round {
  game: GameId
  /** 輪流制先手；null = 未定（決勝局等上局輸家揀）。 */
  first: string | null
  pickBy: string | null
  turn: string | null
  board: string
  last: number
  /** 而家呢步幾時開始（ms），即時五子棋每步 15 秒。 */
  moveAt: number
  scores: Record<string, number>
  winner: Outcome | null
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
  /** [發起人, 對方] */
  players: string[]
  createdBy: string
  stake: Stake
  /** 同意咗而家個彩頭嘅人；改彩頭會重設。 */
  accepted: string[]
  status: Status
  seed: number
  round: number
  rounds: Record<string, Round>
  /** 非同步：輪到嗰刻（ms），48 小時由此起計。 */
  turnAt: number | null
  cancelVotes: string[]
  winner: Outcome | null
  endReason: EndReason | null
  endedAt: number | null
  /** 輸家要做嘅彩頭（轉盤結果由種子決定，重算都一樣）。 */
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
  m.kind === 'coop' ? GAMES.draw.name : m.games.length > 1 ? '綜合賽' : GAMES[m.games[0]].name

/** 已完成嘅局（唔計進行中嗰局）。 */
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

/** 三局兩勝／五局三勝：達門檻提早完；打晒仍同勝局 = 和。未完回傳 null。 */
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

/** 開第 i 局：輪流先手；決勝局（雙方都差一勝）由上局輸家揀，上局和就照輪。 */
export function newRound(m: Pick<Match, 'kind' | 'games' | 'players' | 'bestOf'>, i: number, winners: Outcome[], now: number): Round {
  const game = m.games[i % m.games.length]
  const base: Round = { game, first: null, pickBy: null, turn: null, board: '', last: -1, moveAt: now, scores: {}, winner: null }
  if (m.kind === 'coop') return { ...base, drawer: m.players[i % 2] }
  const spec = BOARD[game]
  if (!spec) return base
  const board = '.'.repeat(spec.w * spec.h)
  const t = tally(winners, m.players)
  const prev = winners[i - 1]
  if (i > 0 && prev && prev !== 'draw' && m.players.every((p) => t[p] === need(m.bestOf) - 1)) {
    return { ...base, board, pickBy: other(m, prev) }
  }
  const first = m.players[i % 2]
  return { ...base, board, first, turn: first }
}

export function stakeText(stake: Stake, seed: number): string | null {
  if (stake.kind === 'none') return null
  if (stake.kind === 'text') return stake.text
  return stake.options[Math.floor(rng(seed ^ 0x5eed)() * stake.options.length)]
}

/** 完場。只有正常分出勝負先有彩頭；斷線判負記戰績冇彩頭；逾期／取消作廢。 */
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
  const rounds = { ...m.rounds, [rk(m.round)]: { ...round, winner, turn: null } }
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

/** 開局前改彩頭：之前嘅同意作廢，要對方再同意。 */
export function editStake(m: Match, me: string, stake: Stake): MatchPatch | null {
  if (m.status !== 'pending' || m.kind === 'coop' || !validStake(stake)) return null
  return { stake, accepted: [me] }
}

/** 同意而家個彩頭；兩個都同意就開局，彩頭由此鎖定。 */
export function accept(m: Match, me: string, now: number, seen: Stake = m.stake): MatchPatch | null {
  if (seen.kind !== m.stake.kind) return null
  if (seen.kind === 'text' && m.stake.kind === 'text' && seen.text !== m.stake.text) return null
  if (seen.kind === 'wheel' && m.stake.kind === 'wheel' && JSON.stringify(seen.options) !== JSON.stringify(m.stake.options)) return null
  if (m.status !== 'pending' || m.accepted.includes(me) || !m.players.includes(me)) return null
  const accepted = [...m.accepted, me]
  if (!m.players.every((p) => accepted.includes(p))) return { accepted }
  return { accepted, status: 'active', round: 0, rounds: { r0: newRound(m, 0, [], now) }, turnAt: now }
}

/** 未開局：任何一方收回／拒絕。開咗局：雙方都撳先取消。 */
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

/** 輪流落子。cell：五子棋係格仔 index，四連棋係行號。 */
export function move(m: Match, me: string, cell: number, now: number): MatchPatch | null {
  const r = current(m)
  const spec = r && BOARD[r.game]
  if (!live(m) || !r || !spec || r.turn !== me || r.winner) return null
  const idx = r.game === 'connect4' ? dropIndex(r.board, spec.w, spec.h, cell) : cell
  if (idx < 0 || r.board[idx] !== '.') return null
  const board = r.board.slice(0, idx) + (me === m.players[0] ? 'a' : 'b') + r.board.slice(idx + 1)
  const next: Round = { ...r, board, last: idx, turn: other(m, me), moveAt: now }
  if (lineWin(board, spec.w, spec.h, idx, spec.need)) return finishRound(m, next, me, now)
  if (!board.includes('.')) return finishRound(m, next, 'draw', now)
  return { rounds: { ...m.rounds, [rk(m.round)]: next }, turnAt: now }
}

/** 同題比分：交咗就唔改得；兩個都交齊就計呢局。 */
export function submitScore(m: Match, me: string, score: number, now: number): MatchPatch | null {
  const r = current(m)
  if (!live(m) || !r || BOARD[r.game] || m.kind === 'coop' || me in r.scores || !m.players.includes(me)) return null
  const next: Round = { ...r, scores: { ...r.scores, [me]: score } }
  if (!(other(m, me) in next.scores)) return { rounds: { ...m.rounds, [rk(m.round)]: next }, turnAt: now }
  return finishRound(m, next, scoreWinner(next.scores, m.players, GAMES[r.game].better), now)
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

/** 打亂字格：答案嘅字加干擾字，湊夠 8 格。 */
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

/** 兩邊心跳都用伺服器時間，所以唔受手機時鐘影響。 */
export const disconnected = (myBeat: number, oppBeat: number) => myBeat - oppBeat > DISCONNECT_MS

/** 非同步逾期：整場作廢（冇勝負、冇彩頭）。 */
export const expire = (m: Match, now: number): MatchPatch | null => (expired(m, now) ? end(m, null, 'expired', now) : null)

/** 即時對戰：對方心跳停咗 60 秒，我判勝；記戰績但唔派彩頭。 */
export function forfeit(m: Match, me: string, myBeat: number, oppBeat: number, now: number): MatchPatch | null {
  if (!live(m) || m.mode !== 'live' || !m.players.includes(me) || !disconnected(myBeat, oppBeat)) return null
  return m.kind === 'coop' ? end(m, null, 'cancelled', now) : end(m, me, 'forfeit', now)
}

/** 輪到邊個做嘢（首頁「輪到你」）。非同步同題遊戲：未交分嗰個。 */
export function waitingOn(m: Match): string[] {
  if (m.status === 'pending') return m.players.filter((p) => !m.accepted.includes(p))
  const r = current(m)
  if (m.status !== 'active' || !r) return []
  if (r.pickBy) return [r.pickBy]
  if (m.kind === 'coop') return [r.strokes ? other(m, r.drawer!) : r.drawer!]
  if (r.turn) return [r.turn]
  return m.players.filter((p) => !(p in r.scores))
}

/** 輸家嘅待辦：固定 id，重算都係同一個。 */
export function stakeTask(m: Match) {
  if (m.status !== 'done' || m.endReason !== 'normal' || !m.winner || m.winner === 'draw' || !m.stakeResult) return null
  return { id: `game_${m.id}`, assignee: other(m, m.winner), title: m.stakeResult, note: `🎮 ${matchTitle(m)}輸咗嘅彩頭` }
}

// ---------- 題目（同種子同題） ----------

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

// ---------- 戰績 ----------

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

/** 分項：每款遊戲每人贏咗幾多局。 */
export function perGame(matches: Match[]) {
  const out: Partial<Record<GameId, Record<string, number>>> = {}
  for (const m of done(matches)) {
    for (const r of Object.values(m.rounds)) {
      if (!r.winner) continue
      const g = (out[r.game] ??= {})
      g[r.winner] = (g[r.winner] ?? 0) + 1
    }
  }
  return out
}

export const coopBest = (matches: Match[]) =>
  Math.max(0, ...matches.filter((m) => m.kind === 'coop' && m.status === 'done').map((m) => m.score))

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

/** 月冠軍：該月整場勝場數最多；同分並列；冇勝場就唔頒。month 0–11。 */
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
