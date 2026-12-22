// Run: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ASYNC_LIMIT_MS, COOP_ROUNDS, VERSUS, accept, achievements, current, disconnected, drawPool, dropIndex, editStake, end,
  expire, expired, forfeit, lineWin, memoryDeck, monthlyChampion, move, newRound, numRace, outcome, pickFirst, pickGames, playerStats, rng,
  stakeTask, submitDrawing, submitGuess, submitScore, voteCancel, waitingOn, wordTiles, type Match, type MatchPatch,
} from './games.ts'

const A = 'alice'
const B = 'bob'
const base = (over: Partial<Match> = {}): Match => ({
  id: 'm1', kind: 'versus', games: ['gomoku'], mode: 'live', bestOf: 3, players: [A, B], createdBy: A,
  stake: { kind: 'text', text: '洗碗' }, accepted: [A], status: 'pending', seed: 42, round: 0, rounds: {},
  turnAt: null, cancelVotes: [], winner: null, endReason: null, endedAt: null, stakeResult: null, score: 0, ...over,
})
const apply = (m: Match, p: MatchPatch | null) => { assert.ok(p, 'expected a change'); return { ...m, ...p } }
const started = (over: Partial<Match> = {}) => apply(base(over), accept(base(over), B, 0))

test('lineWin: five in a row on 13×13 in every direction, four is not enough', () => {
  const put = (cells: number[]) => [...'.'.repeat(169)].map((c, i) => (cells.includes(i) ? 'a' : c)).join('')
  assert.ok(lineWin(put([0, 1, 2, 3, 4]), 13, 13, 2, 5))
  assert.ok(lineWin(put([0, 13, 26, 39, 52]), 13, 13, 52, 5))
  assert.ok(lineWin(put([0, 14, 28, 42, 56]), 13, 13, 28, 5))
  assert.ok(lineWin(put([4, 16, 28, 40, 52]), 13, 13, 4, 5))
  assert.ok(!lineWin(put([0, 1, 2, 3]), 13, 13, 3, 5))
  // 唔會由行尾包過去下一行
  assert.ok(!lineWin(put([11, 12, 13, 14, 15]), 13, 13, 13, 5))
})

test('connect four drops to the lowest empty cell and rejects a full column', () => {
  let b = '.'.repeat(42)
  assert.equal(dropIndex(b, 7, 6, 3), 38)
  for (let i = 0; i < 6; i++) { const at = dropIndex(b, 7, 6, 0); b = b.slice(0, at) + 'a' + b.slice(at + 1) }
  assert.equal(dropIndex(b, 7, 6, 0), -1)
  assert.equal(dropIndex(b, 7, 6, 7), -1)
})

test('best of 3 / 5: threshold ends early, draws count, level wins is a draw', () => {
  assert.equal(outcome([A, A], 3, [A, B]), A)
  assert.equal(outcome([A, B], 3, [A, B]), null)
  assert.equal(outcome([A, 'draw', 'draw'], 3, [A, B]), A)
  assert.equal(outcome([A, B, 'draw'], 3, [A, B]), 'draw')
  assert.equal(outcome([B, B, B], 5, [A, B]), B)
  assert.equal(outcome([A, B, A, B], 5, [A, B]), null)
  assert.equal(outcome([A, B, 'draw', 'draw', 'draw'], 5, [A, B]), 'draw')
})

test('rounds alternate first player; the decider is picked by the previous loser', () => {
  const m = base()
  assert.equal(newRound(m, 0, [], 0).first, A)
  assert.equal(newRound(m, 1, [A], 0).first, B)
  const decider = newRound(m, 2, [B, A], 0)
  assert.equal(decider.first, null)
  assert.equal(decider.pickBy, B)
  // 上局和：照輪
  assert.equal(newRound({ ...m, bestOf: 5 }, 3, [A, B, 'draw'], 0).first, B)
  assert.equal(newRound({ ...m, games: ['memory'] }, 2, [B, A], 0).pickBy, null)
})

test('draw pool: async includes turn-saved and klondike; mixed picks three distinct', () => {
  assert.deepEqual(drawPool('async'), ['gomoku', 'connect4', 'memory', 'numrace', 'klondike'])
  assert.deepEqual(drawPool('live'), VERSUS)
  assert.ok(!drawPool('live').includes('draw'))
  for (let s = 0; s < 50; s++) {
    for (const mode of ['live', 'async'] as const) {
      const g = pickGames('mixed', mode, rng(s))
      assert.equal(new Set(g).size, 3)
      assert.ok(g.every((x) => drawPool(mode).includes(x)))
      assert.ok(drawPool(mode).includes(pickGames('random', mode, rng(s))[0]))
    }
  }
  assert.throws(() => pickGames('cattap', 'async', rng(1)))
  assert.throws(() => pickGames('draw', 'live', rng(1)))
})

test('stake: both must agree, editing resets agreement, locked once started', () => {
  let m = base()
  m = apply(m, editStake(m, B, { kind: 'wheel', options: ['洗碗', '倒垃圾'] }))
  assert.deepEqual(m.accepted, [B])
  assert.equal(accept(m, A, 5, base().stake), null)
  assert.equal(accept(m, B, 0), null)
  m = apply(m, accept(m, A, 5))
  assert.equal(m.status, 'active')
  assert.equal(editStake(m, A, { kind: 'none' }), null)
  assert.equal(editStake(base(), A, { kind: 'text', text: '' }), null)
})

test('gomoku match to the end: winner gets the result, loser gets one fixed-id task', () => {
  let m = started()
  // 每局都由先手連五；三局兩勝，A 贏第一局、B 贏第二局（B 先手）、輸咗第二局嘅 A 揀先手後贏決勝局。
  const playRound = (first: string) => {
    const second = first === A ? B : A
    for (let i = 0; i < 4; i++) { m = apply(m, move(m, first, i, 0)); m = apply(m, move(m, second, 13 + i, 0)) }
    m = apply(m, move(m, first, 4, 0))
  }
  assert.equal(move(m, B, 0, 0), null, 'not your turn')
  playRound(A)
  playRound(B)
  assert.equal(current(m)!.pickBy, A, 'A lost round 2')
  assert.equal(pickFirst(m, B, B, 0), null)
  m = apply(m, pickFirst(m, A, A, 0))
  playRound(A)
  assert.equal(m.status, 'done')
  assert.equal(m.winner, A)
  assert.deepEqual(stakeTask(m), { id: 'game_m1', assignee: B, title: '洗碗', note: '🎮 五子棋落敗彩頭' })
  assert.equal(move(m, B, 100, 0), null, 'finished match takes no moves')
})

test('score games: same problem, compare when both submit; a second submit is ignored', () => {
  let m = started({ games: ['memory'], bestOf: 3, stake: { kind: 'none' } })
  assert.deepEqual(waitingOn(m), [A, B])
  m = apply(m, submitScore(m, A, 30_000, 1))
  assert.equal(submitScore(m, A, 1, 2), null)
  assert.deepEqual(waitingOn(m), [B])
  m = apply(m, submitScore(m, B, 40_000, 3))
  assert.equal(m.round, 1)
  m = apply(m, submitScore(m, A, 30_000, 4))
  m = apply(m, submitScore(m, B, 50_000, 5))
  assert.equal(m.winner, A)
  assert.equal(stakeTask(m), null, 'no stake, no task')
})

test('draws, forfeits, expiry and cancel never hand out a task', () => {
  let m = started({ games: ['numrace'], bestOf: 3 })
  for (let i = 0; i < 3; i++) { m = apply(m, submitScore(m, A, 9, i)); m = apply(m, submitScore(m, B, 9, i)) }
  assert.equal(m.winner, 'draw')
  assert.equal(stakeTask(m), null)

  const forfeit = { ...started(), ...end(started(), A, 'forfeit', 1) }
  assert.equal(forfeit.status, 'done')
  assert.equal(forfeit.winner, A)
  assert.equal(stakeTask(forfeit), null)

  const late = started({ mode: 'async' })
  assert.ok(!expired(late, ASYNC_LIMIT_MS))
  assert.ok(expired(late, ASYNC_LIMIT_MS + 1))
  assert.ok(!expired({ ...late, mode: 'live' }, ASYNC_LIMIT_MS * 2))
  const voided = { ...late, ...end(late, null, 'expired', 1) }
  assert.equal(voided.status, 'void')
  assert.equal(stakeTask(voided), null)

  let c = started()
  c = apply(c, voteCancel(c, A, 1))
  assert.equal(c.status, 'active')
  c = apply(c, voteCancel(c, B, 2))
  assert.equal(c.status, 'cancelled')
  assert.equal(apply(base(), voteCancel(base(), B, 1)).status, 'cancelled', 'decline an invite')
})

test('disconnect after 60 s by server heartbeats', () => {
  assert.ok(!disconnected(100_000, 40_000))
  assert.ok(disconnected(100_001, 40_000))
})

test('wheel result is fixed by the seed', () => {
  const m = started({ stake: { kind: 'wheel', options: ['甲', '乙', '丙'] } })
  const r1 = end(m, A, 'normal', 1).stakeResult
  assert.ok(['甲', '乙', '丙'].includes(r1!))
  assert.equal(end(m, A, 'normal', 99).stakeResult, r1)
})

test('draw & guess: co-op score adds up over five words, no winner', () => {
  let m = apply(base({ kind: 'coop', games: ['draw'], stake: { kind: 'none' } }), accept(base({ kind: 'coop', games: ['draw'], stake: { kind: 'none' } }), B, 0))
  for (let i = 0; i < COOP_ROUNDS; i++) {
    const drawer = current(m)!.drawer!
    const guesser = drawer === A ? B : A
    assert.equal(submitGuess(m, guesser, '貓咪', 0, 0), null, 'nothing to guess yet')
    m = apply(m, submitDrawing(m, drawer, '貓咪', '1,2,3', 0))
    m = apply(m, submitGuess(m, guesser, i === 0 ? '狗' : '貓咪', 3000, 0))
  }
  assert.equal(m.status, 'done')
  assert.equal(m.winner, null)
  assert.equal(m.score, 4 * 19)
  assert.equal(stakeTask(m), null)
  const tiles = wordTiles('朱古力', 7)
  assert.equal(tiles.length, 8)
  for (const c of '朱古力') assert.ok(tiles.includes(c))
})

test('same seed gives both players the same puzzle', () => {
  assert.deepEqual(memoryDeck(9), memoryDeck(9))
  assert.notDeepEqual(memoryDeck(9), memoryDeck(10))
  const q = numRace(3)
  assert.deepEqual(q, numRace(3))
  assert.ok(q.every((x) => x.choices.includes(x.answer) && new Set(x.choices).size === 4))
})

test('stats, streaks, achievements and monthly champion', () => {
  const at = (y: number, mo: number, d: number) => new Date(y, mo, d).getTime()
  const fin = (id: string, winner: string, endedAt: number, stakeResult: string | null = null): Match =>
    base({ id, status: 'done', endReason: 'normal', winner, endedAt, stakeResult, rounds: { r0: { ...newRound(base(), 0, [], 0), winner } } })
  const ms = [
    fin('1', A, at(2026, 11, 1), '洗碗'), fin('2', A, at(2026, 11, 2)), fin('3', B, at(2026, 11, 3)),
    fin('4', A, at(2026, 11, 4)), fin('5', A, at(2026, 11, 5)), fin('6', A, at(2026, 11, 6)), fin('7', 'draw', at(2026, 11, 7)),
    fin('8', B, at(2026, 10, 1)), fin('9', A, at(2026, 10, 2)),
    base({ id: 'v', status: 'void', winner: null, endedAt: at(2026, 11, 8) }),
  ]
  const s = playerStats(ms, A)
  assert.deepEqual([s.wins, s.losses, s.draws, s.best, s.streak, s.stakesWon], [6, 2, 1, 3, 0, 1])
  assert.equal(s.rate, 67)
  assert.ok(achievements(ms, A).find((x) => x.id === 'streak3')!.ok)
  assert.ok(!achievements(ms, B).find((x) => x.id === 'streak3')!.ok)
  assert.deepEqual(monthlyChampion(ms, 2026, 11), [A])
  assert.deepEqual(monthlyChampion(ms, 2026, 10), [A, B], 'tie shares the title')
  assert.deepEqual(monthlyChampion(ms, 2026, 9), [], 'no wins, no champion')
})

test('expire voids only overdue async matches; forfeit only for live after 60 s silence', () => {
  const a = started({ mode: 'async' })
  assert.equal(expire(a, a.turnAt! + ASYNC_LIMIT_MS), null)
  const v = apply(a, expire(a, a.turnAt! + ASYNC_LIMIT_MS + 1))
  assert.equal(v.status, 'void')
  assert.equal(stakeTask(v), null)
  const l = started({ mode: 'live' })
  assert.equal(forfeit(l, A, 100_000, 50_000, 1), null)
  assert.equal(forfeit(a, A, 200_000, 0, 1), null, 'async never forfeits')
  const f = apply(l, forfeit(l, A, 200_000, 100_000, 1))
  assert.equal(f.winner, A)
  assert.equal(f.endReason, 'forfeit')
  assert.equal(stakeTask(f), null)
})
