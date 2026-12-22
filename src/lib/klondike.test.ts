// 雙人紙牌接龍（Klondike）完整單元測試：可解牌序、規則、三檔難度、提示、一鍵收牌、對戰與合作結算、moveSeq 防覆蓋。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  KLONDIKE_CONFIG, applyKlondikeMove, canAutoCollect, canPlaceOnFoundation, canPlaceOnTableau, canRecycleStock,
  canUndoKlondike, compareKlondikeVersus, findKlondikeHint, findSmartMoveForSource, foundationCount, generateSolvableDeal,
  hasSurpassedEndedOpponent, isKlondikeCleared, packKlondikeBoard, remainingRecycles, remainingUndos, verifyKlondikeSolvable,
  type KlondikeBoard, type KlondikePlayerState,
} from './klondike.ts'
import {
  accept, current, drawPool, klondikeCoopMove, klondikeCoopPropose, klondikeCoopRespond, klondikeCoopStats,
  klondikeVersusEnd, klondikeVersusMove, matchTitle, formatLabel, perGame, playerStats, stakeTask, waitingOn,
  type Match, type MatchPatch,
} from './games.ts'

const A = 'alice'
const B = 'bob'

const card = (suit: 0 | 1 | 2 | 3, rank: number) => suit * 13 + (rank - 1)

const makeKlondikeMatch = (over: Partial<Match> = {}): Match => ({
  id: 'km1',
  kind: 'versus',
  games: ['klondike'],
  mode: 'live',
  bestOf: 1,
  difficulty: 'easy',
  players: [A, B],
  createdBy: A,
  stake: { kind: 'text', text: '洗碗' },
  accepted: [A],
  status: 'pending',
  seed: 2026,
  round: 0,
  rounds: {},
  turnAt: null,
  cancelVotes: [],
  winner: null,
  endReason: null,
  endedAt: null,
  stakeResult: null,
  score: 0,
  ...over,
})

const applyPatch = (m: Match, p: MatchPatch | null): Match => {
  assert.ok(p, 'expected valid patch')
  return { ...m, ...p }
}

const startMatch = (over: Partial<Match> = {}): Match => {
  const m = makeKlondikeMatch(over)
  return applyPatch(m, accept(m, B, 1000))
}

const emptyBoard = (over: Partial<KlondikeBoard> = {}): KlondikeBoard => ({
  stock: [],
  waste: [],
  foundations: [[], [], [], []],
  tableau: [[], [], [], [], [], [], []],
  faceUpFrom: [0, 0, 0, 0, 0, 0, 0],
  moves: 0,
  score: 0,
  recycles: 0,
  undoUsed: 0,
  undoStack: [],
  ...over,
})

// ---------- 1. 保證可解牌序產生器 ----------

test('klondike solvable deal generator: 52 unique cards, deterministic per seed & verified solvable across all 3 difficulties', () => {
  const difficulties = ['easy', 'standard', 'expert'] as const
  const seeds = [1, 7, 42, 99, 2026, 77777, 123456, 987654]

  for (const diff of difficulties) {
    for (const seed of seeds) {
      const d1 = generateSolvableDeal(seed, diff)
      const d2 = generateSolvableDeal(seed, diff)
      assert.deepEqual(d1, d2, `same seed ${seed} (${diff}) must produce identical deal`)

      const allCards = [...d1.stock, ...d1.waste, ...d1.foundations.flat(), ...d1.tableau.flat()]
      assert.equal(allCards.length, 52, 'must have 52 cards')
      assert.equal(new Set(allCards).size, 52, 'all 52 cards must be unique')
      assert.equal(d1.stock.length, 24, 'stock must start with 24 cards')
      assert.deepEqual(d1.tableau.map((c) => c.length), [1, 2, 3, 4, 5, 6, 7])
      assert.deepEqual(d1.faceUpFrom, [0, 1, 2, 3, 4, 5, 6])
      assert.equal(verifyKlondikeSolvable(d1, diff, 500), true, `deal (${seed}, ${diff}) must be provably solvable`)
    }
  }
})

// ---------- 2. 核心規則：紅黑交替降序、空列放 K、同花 A→K、整疊移牌、自動翻牌與拉回收牌 ----------

test('klondike rules: alternating colors, empty col K only, same-suit A->K, multi-card stack, auto-flip & foundation pull-back', () => {
  // 紅黑交替降序
  assert.equal(canPlaceOnTableau(card(1, 6), [card(0, 7)]), true) // ♥6 on ♠7
  assert.equal(canPlaceOnTableau(card(3, 6), [card(2, 7)]), true) // ♦6 on ♣7
  assert.equal(canPlaceOnTableau(card(0, 6), [card(2, 7)]), false) // ♠6 on ♣7 (同色拒絕)
  assert.equal(canPlaceOnTableau(card(1, 8), [card(0, 7)]), false) // 升序拒絕

  // 空列只放 K
  assert.equal(canPlaceOnTableau(card(0, 13), []), true) // ♠K
  assert.equal(canPlaceOnTableau(card(1, 12), []), false) // ♥Q 不可放空列

  // 同花 A → K
  assert.equal(canPlaceOnFoundation(card(0, 1), []), true) // ♠A
  assert.equal(canPlaceOnFoundation(card(0, 2), []), false)
  assert.equal(canPlaceOnFoundation(card(0, 2), [card(0, 1)]), true) // ♠2 on ♠A
  assert.equal(canPlaceOnFoundation(card(1, 2), [card(0, 1)]), false) // ♥2 on ♠A

  // 整疊移牌＋自動翻開底層暗牌
  const b0 = emptyBoard({
    tableau: [
      [card(2, 9), card(1, 7), card(0, 6)], // index 0 為暗牌 ♣9，index 1..2 為明牌 ♥7, ♠6
      [card(2, 8)], // ♣8
      [],
      [],
      [],
      [],
      [],
    ],
    faceUpFrom: [1, 0, 0, 0, 0, 0, 0],
  })
  const movedStack = applyKlondikeMove(b0, { type: 'tableauToTableau', fromCol: 0, cardIndex: 1, toCol: 1 }, 'standard')
  assert.ok(movedStack)
  assert.equal(movedStack.flipped, true, 'should auto-flip exposed face-down card')
  assert.deepEqual(movedStack.board.tableau[0], [card(2, 9)])
  assert.equal(movedStack.board.faceUpFrom[0], 0, 'newly exposed ♣9 must now be face-up')
  assert.deepEqual(movedStack.board.tableau[1], [card(2, 8), card(1, 7), card(0, 6)])
  assert.equal(movedStack.board.score, 5)

  // 經典策略：將收牌位頂牌拉回牌列
  const b1 = emptyBoard({
    foundations: [[card(1, 1), card(1, 2), card(1, 3)], [], [], []], // ♥3 在頂
    tableau: [[card(0, 4)], [], [], [], [], [], []], // ♠4
    faceUpFrom: [0, 0, 0, 0, 0, 0, 0],
    score: 30,
  })
  const pullBack = applyKlondikeMove(b1, { type: 'foundationToTableau', foundation: 0, toCol: 0 }, 'standard')
  assert.ok(pullBack)
  assert.deepEqual(pullBack.board.foundations[0], [card(1, 1), card(1, 2)])
  assert.deepEqual(pullBack.board.tableau[0], [card(0, 4), card(1, 3)])
  assert.equal(pullBack.board.score, 15)
})

// ---------- 3. 三檔難度：抽 1／抽 3、循環上限、悔牌上限、提示與一鍵收牌 ----------

test('klondike three difficulties: draw-1 vs draw-3, recycle cap, undo limits, hints & auto-collect', () => {
  assert.equal(KLONDIKE_CONFIG.easy.drawCount, 1)
  assert.equal(KLONDIKE_CONFIG.standard.maxUndos, 3)
  assert.equal(KLONDIKE_CONFIG.expert.drawCount, 3)
  assert.equal(KLONDIKE_CONFIG.expert.maxRecycles, 3)
  assert.equal(KLONDIKE_CONFIG.expert.maxUndos, 0)

  // 高手：抽 3 張＋限循環 3 次
  let exp = emptyBoard({
    stock: [card(0, 5), card(1, 6), card(2, 7), card(3, 8)],
  })
  const d1 = applyKlondikeMove(exp, { type: 'draw' }, 'expert')!
  assert.equal(d1.board.waste.length, 3)
  assert.equal(d1.board.stock.length, 1)
  exp = applyKlondikeMove(d1.board, { type: 'draw' }, 'expert')!.board
  assert.equal(exp.waste.length, 4)
  assert.equal(exp.stock.length, 0)
  // 高手禁止悔牌
  assert.equal(canUndoKlondike(exp, 'expert'), false)
  assert.equal(applyKlondikeMove(exp, { type: 'undo' }, 'expert'), null)

  // 循環 3 次後不可再循環
  for (let pass = 1; pass <= 3; pass++) {
    assert.equal(canRecycleStock(exp, 'expert'), true)
    exp = applyKlondikeMove(exp, { type: 'draw' }, 'expert')!.board
    assert.equal(exp.recycles, pass)
    assert.equal(remainingRecycles(exp, 'expert'), 3 - pass)
    // 把 4 張抽完
    exp = applyKlondikeMove(exp, { type: 'draw' }, 'expert')!.board
    exp = applyKlondikeMove(exp, { type: 'draw' }, 'expert')!.board
  }
  assert.equal(canRecycleStock(exp, 'expert'), false)
  assert.equal(applyKlondikeMove(exp, { type: 'draw' }, 'expert'), null)

  // 標準：每局最多 3 次悔牌
  let std = emptyBoard({ stock: [card(0, 1), card(0, 2), card(0, 3), card(0, 4)] })
  for (let u = 0; u < 3; u++) {
    std = applyKlondikeMove(std, { type: 'draw' }, 'standard')!.board
    assert.equal(canUndoKlondike(std, 'standard'), true)
    std = applyKlondikeMove(std, { type: 'undo' }, 'standard')!.board
    assert.equal(std.undoUsed, u + 1)
    assert.equal(remainingUndos(std, 'standard'), 2 - u)
  }
  std = applyKlondikeMove(std, { type: 'draw' }, 'standard')!.board
  assert.equal(canUndoKlondike(std, 'standard'), false)
  assert.equal(applyKlondikeMove(std, { type: 'undo' }, 'standard'), null)

  // 輕鬆提示與智能移牌
  const hintBoard = emptyBoard({
    tableau: [[card(0, 1)], [], [], [], [], [], []],
    faceUpFrom: [0, 0, 0, 0, 0, 0, 0],
  })
  const hint = findKlondikeHint(hintBoard, 'easy')
  assert.ok(hint)
  assert.equal(hint.move.type, 'tableauToFoundation')
  const smart = findSmartMoveForSource(hintBoard, { zone: 'tableau', col: 0, cardIndex: 0 })
  assert.deepEqual(smart, { type: 'tableauToFoundation', fromCol: 0, foundation: 0 })

  // 一鍵收牌：所有暗牌翻開且牌庫為空，自動收齊四門 52 張
  const almostDone = emptyBoard({
    foundations: [
      Array.from({ length: 12 }, (_, i) => card(0, i + 1)),
      Array.from({ length: 12 }, (_, i) => card(1, i + 1)),
      Array.from({ length: 13 }, (_, i) => card(2, i + 1)),
      Array.from({ length: 13 }, (_, i) => card(3, i + 1)),
    ],
    tableau: [[card(0, 13)], [card(1, 13)], [], [], [], [], []],
    faceUpFrom: [0, 0, 0, 0, 0, 0, 0],
  })
  assert.equal(canAutoCollect(almostDone, 'expert'), true)
  const collected = applyKlondikeMove(almostDone, { type: 'autoCollect' }, 'expert')!
  assert.equal(isKlondikeCleared(collected.board), true)
  assert.equal(foundationCount(collected.board), 52)
})

// ---------- 4. 同牌序對戰勝負、卡局比較與系統整合 ----------

test('klondike versus: drawPool inclusion, live instant-clear win, stuck comparison tiebreakers & async settlement', () => {
  assert.ok(drawPool('live').includes('klondike'))
  assert.ok(drawPool('async').includes('klondike'))

  // 1. 雙方比較純函數：清場勝未清場、同清場比用時→步數→得分、皆未清場比收牌→得分→用時
  const mkPlayer = (
    status: KlondikePlayerState['status'],
    fndCount: number,
    score: number,
    elapsedMs: number,
    moves: number,
  ): KlondikePlayerState => {
    const foundations: number[][] = [[], [], [], []]
    for (let i = 0; i < fndCount; i++) foundations[Math.floor(i / 13)].push(i)
    return {
      boardJson: packKlondikeBoard(emptyBoard({ foundations, score, moves })),
      foundations: fndCount,
      score,
      moves,
      status,
      startedAt: 0,
      finishedAt: elapsedMs,
      elapsedMs,
      seq: 1,
    }
  }
  assert.equal(compareKlondikeVersus(A, mkPlayer('cleared', 52, 200, 60_000, 90), B, mkPlayer('ended', 48, 500, 30_000, 80)), A)
  assert.equal(compareKlondikeVersus(A, mkPlayer('cleared', 52, 200, 50_000, 90), B, mkPlayer('cleared', 52, 300, 60_000, 80)), A)
  assert.equal(compareKlondikeVersus(A, mkPlayer('cleared', 52, 200, 50_000, 85), B, mkPlayer('cleared', 52, 300, 50_000, 90)), A)
  assert.equal(compareKlondikeVersus(A, mkPlayer('ended', 30, 100, 90_000, 70), B, mkPlayer('ended', 28, 400, 20_000, 50)), A)
  assert.equal(compareKlondikeVersus(A, mkPlayer('ended', 30, 220, 90_000, 70), B, mkPlayer('ended', 30, 180, 20_000, 50)), A)
  assert.equal(compareKlondikeVersus(A, mkPlayer('ended', 30, 220, 40_000, 70), B, mkPlayer('ended', 30, 220, 60_000, 50)), A)
  assert.equal(compareKlondikeVersus(A, mkPlayer('ended', 30, 220, 40_000, 70), B, mkPlayer('ended', 30, 220, 40_000, 50)), 'draw')

  // 2. 即時對戰：A 先收齊 52 張立即勝出並產生單一彩頭待辦
  let liveM = startMatch({ mode: 'live', difficulty: 'standard' })
  assert.equal(matchTitle(liveM), '紙牌接龍')
  assert.equal(formatLabel(liveM), '同牌序單局')
  assert.deepEqual(waitingOn(liveM), [A, B])
  // 注入差一張清場的盤面驗證即時清場即勝
  const r0 = current(liveM)!
  assert.equal(r0.klondike!.boards![A].boardJson, r0.klondike!.boards![B].boardJson, 'versus players must share identical initial deal')
  const nearWin = emptyBoard({
    foundations: [
      Array.from({ length: 12 }, (_, i) => card(0, i + 1)),
      Array.from({ length: 13 }, (_, i) => card(1, i + 1)),
      Array.from({ length: 13 }, (_, i) => card(2, i + 1)),
      Array.from({ length: 13 }, (_, i) => card(3, i + 1)),
    ],
    tableau: [[card(0, 13)], [], [], [], [], [], []],
    faceUpFrom: [0, 0, 0, 0, 0, 0, 0],
  })
  const nearWinJson = packKlondikeBoard(nearWin)
  liveM = {
    ...liveM,
    rounds: {
      r0: {
        ...r0,
        klondike: {
          ...r0.klondike!,
          boards: {
            ...r0.klondike!.boards!,
            [A]: { ...r0.klondike!.boards![A], boardJson: nearWinJson, foundations: 51 },
          },
        },
      },
    },
  }
  liveM = applyPatch(liveM, klondikeVersusMove(liveM, A, { type: 'tableauToFoundation', fromCol: 0, foundation: 0 }, 12_000))
  assert.equal(liveM.status, 'done')
  assert.equal(liveM.winner, A)
  assert.deepEqual(stakeTask(liveM), { id: 'game_km1', assignee: B, title: '洗碗', note: '🎮 紙牌接龍落敗彩頭' })
  assert.equal(playerStats([liveM], A).wins, 1)
  assert.equal(perGame([liveM]).klondike?.[A], 1)

  // 3. 即時對戰卡局：A 宣告結束後，B 收牌超越 A 可鎖定提早判勝
  let stuckM = startMatch({ id: 'km2', mode: 'live', difficulty: 'easy' })
  stuckM = applyPatch(stuckM, klondikeVersusEnd(stuckM, A, 5_000))
  assert.equal(stuckM.status, 'active', 'game continues until B finishes or surpasses and settles')
  assert.deepEqual(waitingOn(stuckM), [B])
  const sr0 = current(stuckM)!
  stuckM = {
    ...stuckM,
    rounds: {
      r0: {
        ...sr0,
        klondike: {
          ...sr0.klondike!,
          boards: {
            ...sr0.klondike!.boards!,
            [B]: {
              ...sr0.klondike!.boards![B],
              boardJson: packKlondikeBoard(emptyBoard({ foundations: [[card(0, 1)], [], [], []], score: 10 })),
              foundations: 1,
              score: 10,
            },
          },
        },
      },
    },
  }
  assert.equal(hasSurpassedEndedOpponent(current(stuckM)!.klondike!.boards![B], current(stuckM)!.klondike!.boards![A]), true)
  stuckM = applyPatch(stuckM, klondikeVersusEnd(stuckM, B, 9_000))
  assert.equal(stuckM.status, 'done')
  assert.equal(stuckM.winner, B)

  // 4. 非同步對戰：A 先清場後不會提前結束，須等 B 完局才比用時結算
  let asyncM = startMatch({ id: 'km3', mode: 'async', difficulty: 'easy', stake: { kind: 'none' } })
  const ar0 = current(asyncM)!
  asyncM = {
    ...asyncM,
    rounds: {
      r0: {
        ...ar0,
        klondike: {
          ...ar0.klondike!,
          boards: {
            [A]: { ...ar0.klondike!.boards![A], boardJson: nearWinJson, foundations: 51, startedAt: 1000 },
            [B]: { ...ar0.klondike!.boards![B], boardJson: nearWinJson, foundations: 51, startedAt: 1000 },
          },
        },
      },
    },
  }
  asyncM = applyPatch(asyncM, klondikeVersusMove(asyncM, A, { type: 'tableauToFoundation', fromCol: 0, foundation: 0 }, 31_000))
  assert.equal(asyncM.status, 'active', 'async match waits for opponent to finish')
  assert.deepEqual(waitingOn(asyncM), [B])
  asyncM = applyPatch(asyncM, klondikeVersusMove(asyncM, B, { type: 'tableauToFoundation', fromCol: 0, foundation: 0 }, 21_000))
  assert.equal(asyncM.status, 'done')
  assert.equal(asyncM.winner, B, 'faster clear time wins async tie')
})

// ---------- 5. 共用一局合作清牌：moveSeq 防覆蓋、重開／結束提議、純合作無彩頭 ----------

test('klondike coop: moveSeq concurrency guard, restart/end proposal consent & pure coop completion stats', () => {
  let m = startMatch({ id: 'kc1', kind: 'coop', stake: { kind: 'none' }, bestOf: 1, difficulty: 'easy' })
  assert.equal(matchTitle(m), '紙牌接龍（合作）')
  assert.equal(formatLabel(m), '共用一局合作')
  assert.deepEqual(waitingOn(m), [A, B])

  // A 正常抽牌，moveSeq 0 → 1
  m = applyPatch(m, klondikeCoopMove(m, A, { type: 'draw' }, 0, 2000))
  const c1 = current(m)!.klondike!.coop!
  assert.equal(c1.moveSeq, 1)
  assert.equal(c1.lastAction?.by, A)

  // B 用過期 expectedSeq=0 並發提交 → 拒絕（回傳 null，絕不覆蓋或遺失牌）
  assert.equal(klondikeCoopMove(m, B, { type: 'draw' }, 0, 2100), null)
  // B 用最新 expectedSeq=1 提交 → 成功
  m = applyPatch(m, klondikeCoopMove(m, B, { type: 'draw' }, 1, 2200))
  assert.equal(current(m)!.klondike!.coop!.moveSeq, 2)

  // 提議重開新牌：自己不能同意自己，須對方同意
  const oldSeed = current(m)!.klondike!.dealSeed
  m = applyPatch(m, klondikeCoopPropose(m, A, 'restart', 3000))
  assert.deepEqual(waitingOn(m), [B])
  assert.equal(klondikeCoopRespond(m, A, true, 3100), null, 'proposer cannot self-approve')
  m = applyPatch(m, klondikeCoopRespond(m, B, true, 3200))
  assert.notEqual(current(m)!.klondike!.dealSeed, oldSeed)
  assert.equal(current(m)!.klondike!.coop!.restartCount, 1)
  assert.equal(current(m)!.klondike!.coop!.proposal, null)

  // 合作清場 52 張 → 純合作結算（winner=null, stakeResult=null, 計入 klondikeCoopStats）
  const r0 = current(m)!
  const almostClear = emptyBoard({
    foundations: [
      Array.from({ length: 12 }, (_, i) => card(0, i + 1)),
      Array.from({ length: 13 }, (_, i) => card(1, i + 1)),
      Array.from({ length: 13 }, (_, i) => card(2, i + 1)),
      Array.from({ length: 13 }, (_, i) => card(3, i + 1)),
    ],
    tableau: [[card(0, 13)], [], [], [], [], [], []],
    faceUpFrom: [0, 0, 0, 0, 0, 0, 0],
    moves: 41,
    score: 510,
  })
  m = {
    ...m,
    rounds: {
      r0: {
        ...r0,
        klondike: {
          ...r0.klondike!,
          coop: {
            ...r0.klondike!.coop!,
            boardJson: packKlondikeBoard(almostClear),
            foundations: 51,
            moves: 41,
            score: 510,
            startedAt: 5000,
            moveSeq: 10,
          },
        },
      },
    },
  }
  m = applyPatch(m, klondikeCoopMove(m, B, { type: 'tableauToFoundation', fromCol: 0, foundation: 0 }, 10, 65_000))
  assert.equal(m.status, 'done')
  assert.equal(m.winner, null)
  assert.equal(m.stakeResult, null)
  assert.equal(stakeTask(m), null)

  const stats = klondikeCoopStats([m])
  assert.deepEqual(stats, { clears: 1, bestTimeMs: 60_000, bestMoves: 42 })
})
