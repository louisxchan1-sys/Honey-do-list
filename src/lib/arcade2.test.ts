// Honey-do Arcade 2.0 批次一完整單元測試：單局與難度、舊戰績兼容、五子棋禁手與悔棋、四連棋 8×7 與 Pop Out、貓咪快手與貓咪彈球 2D 物理。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  accept, current, defaultBestOf, formatLabel, matchDifficulty, monthlyChampion, move, moveLimitMs, newRound, outcome,
  playerStats, randomMove, requestUndo, respondUndo, stakeTask, submitHeadToHeadResult, waitingOn,
  type Match, type MatchPatch,
} from './games.ts'
import { analyzeGomokuThreats, checkForbidden, findGomokuWinLine, getForbiddenMap, gomokuSize } from './gomoku.ts'
import { applyPopOut, canPopOut, connect4Spec, encodePopCell, evaluatePopOutOutcome, findConnect4Threats } from './connect4.ts'
import {
  CATTAP_FEVER_START_MS, applyCatTapHit, buildCatTapPlan, comboMultiplier, initialCatTapState, isFeverTime, targetCellAt,
} from './cattap.ts'
import {
  PINBALL_BALL_R, PINBALL_DURATION_MS, PINBALL_H, PINBALL_W, PINBALL_WIN_GOALS,
  createPinballState, getFlipperGeoms, mapFlipperInput, reconcilePinball, serializePinball, stepPinball, toViewPoint, toWorldPoint,
} from './pinball.ts'

const A = 'alice'
const B = 'bob'

const makeMatch = (over: Partial<Match> = {}): Match => ({
  id: 'm2',
  kind: 'versus',
  games: ['gomoku'],
  mode: 'live',
  bestOf: 1,
  difficulty: 'standard',
  players: [A, B],
  createdBy: A,
  stake: { kind: 'text', text: '請飲咖啡' },
  accepted: [A],
  status: 'pending',
  seed: 77,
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
  const m = makeMatch(over)
  return applyPatch(m, accept(m, B, 1000))
}

const buildBoard = (size: number, marks: Record<string, [number, number][]>) => {
  const g = Array<string>(size * size).fill('.')
  for (const [ch, coords] of Object.entries(marks)) {
    for (const [x, y] of coords) g[y * size + x] = ch
  }
  return g.join('')
}

// ---------- 1. 單局快玩、共用難度與舊戰績兼容 ----------

test('single-game default (bestOf=1), difficulty defaults & legacy v1 compatibility', () => {
  assert.equal(defaultBestOf('gomoku'), 1)
  assert.equal(defaultBestOf('random'), 1)
  assert.equal(defaultBestOf('mixed'), 3)

  assert.equal(outcome([A], 1, [A, B]), A)
  assert.equal(outcome(['draw'], 1, [A, B]), 'draw')

  // 模擬舊版 v1 文件（無 difficulty 欄位，13×13 棋盤）
  const legacyV1: Match = {
    ...makeMatch({ bestOf: 3 }),
    difficulty: undefined,
    status: 'done',
    endReason: 'normal',
    winner: A,
    endedAt: new Date(2026, 11, 10).getTime(),
    rounds: { r0: { ...newRound(makeMatch({ difficulty: 'easy' }), 0, [], 0), winner: A } },
  }
  assert.equal(matchDifficulty(legacyV1), 'standard')
  assert.equal(gomokuSize(matchDifficulty(legacyV1), '.'.repeat(169)), 13)
  assert.equal(formatLabel(legacyV1), '3 局 2 勝')

  // 2.0 單局快玩直接結算並計入總戰績與月冠軍
  let single = startMatch({ bestOf: 1, difficulty: 'easy', games: ['gomoku'] })
  assert.equal(formatLabel(single), '單局')
  assert.equal(current(single)!.board.length, 169)
  assert.equal(moveLimitMs('gomoku', 'easy'), 25_000)
  assert.equal(moveLimitMs('gomoku', 'standard'), 18_000)
  assert.equal(moveLimitMs('gomoku', 'expert'), 12_000)
  for (let i = 0; i < 4; i++) {
    single = applyPatch(single, move(single, A, i, 2000 + i))
    single = applyPatch(single, move(single, B, 13 + i, 2000 + i))
  }
  single = applyPatch(single, move(single, A, 4, new Date(2026, 11, 12).getTime()))
  assert.equal(single.status, 'done')
  assert.equal(single.winner, A)
  assert.deepEqual(stakeTask(single), { id: 'game_m2', assignee: B, title: '請飲咖啡', note: '🎮 五子棋落敗彩頭' })

  const stats = playerStats([legacyV1, single], A)
  assert.equal(stats.wins, 2)
  assert.equal(stats.streak, 2)
  assert.deepEqual(monthlyChampion([legacyV1, single], 2026, 11), [A])
})

// ---------- 2. 五子棋連珠黑棋禁手引擎與悔棋 ----------

test('gomoku Renju forbidden engine: overline, 4-4, 3-3, exact-5 override, white unrestricted', () => {
  const N = 15
  const at = (x: number, y: number) => y * N + x

  // 長連禁手（6 連）
  const overBoard = buildBoard(N, { a: [[2, 7], [3, 7], [4, 7], [6, 7], [7, 7]] })
  assert.equal(checkForbidden(overBoard, N, at(5, 7), 'a'), 'overline')

  // 五連優先：同時有橫向恰好五連與縱向六連時，黑棋直接獲勝，不判禁手
  const exactOverride = buildBoard(N, {
    a: [
      [3, 7], [4, 7], [6, 7], [7, 7], // 橫向缺 (5,7) 即成恰好 5 連
      [5, 4], [5, 5], [5, 6], [5, 8], [5, 9], // 縱向補 (5,7) 會變 6 連
    ],
  })
  assert.equal(checkForbidden(exactOverride, N, at(5, 7), 'a'), null)

  // 四四禁手（十字交叉兩個四）
  const fourFour = buildBoard(N, {
    a: [
      [4, 7], [5, 7], [6, 7], // 橫三
      [7, 4], [7, 5], [7, 6], // 縱三
    ],
  })
  assert.equal(checkForbidden(fourFour, N, at(7, 7), 'a'), 'four-four')

  // 同軸雙跳四禁手（B _ B [.] B _ B）
  const sameLine44 = buildBoard(N, {
    a: [[4, 7], [6, 7], [8, 7], [10, 7]],
  })
  assert.equal(checkForbidden(sameLine44, N, at(7, 7), 'a'), 'four-four')

  // 活三三三禁手（十字交叉兩個活三）
  const threeThree = buildBoard(N, {
    a: [
      [5, 7], [6, 7],
      [7, 5], [7, 6],
    ],
  })
  assert.equal(checkForbidden(threeThree, N, at(7, 7), 'a'), 'three-three')
  assert.equal(getForbiddenMap(threeThree, N, 'a').get(at(7, 7)), 'three-three')

  // 單側被白棋封堵的三不屬活三 → 合法落點
  const blockedThree = buildBoard(N, {
    a: [[5, 7], [6, 7], [7, 5], [7, 6]],
    b: [[4, 7]], // 封死橫向活三左端
  })
  assert.equal(checkForbidden(blockedThree, N, at(7, 7), 'a'), null)

  // 高手對局中黑棋不可落於禁手格，白棋則不受限（6 連照勝）
  let m = startMatch({ difficulty: 'expert', games: ['gomoku'] })
  const r0 = current(m)!
  m = { ...m, rounds: { r0: { ...r0, board: threeThree, turn: A } } }
  assert.equal(move(m, A, at(7, 7), 100), null, 'black cannot play 3-3 in expert')

  // 白棋 6 連直接獲勝
  const whiteOver = buildBoard(N, { b: [[2, 7], [3, 7], [4, 7], [6, 7], [7, 7]] })
  const mw = { ...m, rounds: { r0: { ...r0, board: whiteOver, turn: B } } }
  const afterWhite = applyPatch(mw, move(mw, B, at(5, 7), 200))
  assert.equal(afterWhite.winner, B)
  assert.ok(findGomokuWinLine(current(afterWhite)!.board, N, at(5, 7), false)!.length >= 6)

  // randomMove 亦會自動避開高手黑棋禁手
  const pick = randomMove('gomoku', threeThree, () => 0, 'expert', 'a')
  assert.equal(checkForbidden(threeThree, N, pick, 'a'), null)
})

test('gomoku threats & easy-mode undo flow (consent required, once per player)', () => {
  const N = 13
  const b = buildBoard(N, { a: [[4, 4], [5, 4], [6, 4]], b: [[2, 8], [3, 8], [4, 8], [5, 8]] })
  const easyThreats = analyzeGomokuThreats(b, N, 'both')
  assert.ok(easyThreats.some((t) => t.level === 'four' && t.side === 'b'))
  assert.ok(easyThreats.some((t) => t.level === 'open3' && t.side === 'a'))
  const stdThreats = analyzeGomokuThreats(b, N, 'four')
  assert.ok(stdThreats.every((t) => t.level === 'four'))
  assert.deepEqual(analyzeGomokuThreats(b, N, 'none'), [])

  // 輕鬆模式悔棋流程（含非同步模式）
  let m = startMatch({ difficulty: 'easy', mode: 'async', games: ['gomoku'] })
  assert.equal(requestUndo(m, A, 10), null, 'no moves yet')
  m = applyPatch(m, move(m, A, 84, 20))
  m = applyPatch(m, requestUndo(m, A, 30))
  assert.deepEqual(waitingOn(m), [B], 'waiting on opponent to respond to undo')
  assert.equal(move(m, B, 85, 40), null, 'moves paused while undo pending')

  // 對方先拒絕 → 保留盤面且未扣次數
  m = applyPatch(m, respondUndo(m, B, false, 50))
  assert.equal(current(m)!.board[84], 'a')
  assert.equal(current(m)!.undoReq, null)

  // 再請求並獲對方同意 → 退回該手、輪回 A 落子、扣減 1 次額度
  m = applyPatch(m, requestUndo(m, A, 60))
  m = applyPatch(m, respondUndo(m, B, true, 70))
  assert.equal(current(m)!.board[84], '.')
  assert.equal(current(m)!.turn, A)
  assert.equal(current(m)!.undoUsed?.[A], 1)

  // 再落子後不可第二次悔棋
  m = applyPatch(m, move(m, A, 85, 80))
  assert.equal(requestUndo(m, A, 90), null, 'undo limit exhausted')

  // 標準與高手不可悔棋
  let std = startMatch({ difficulty: 'standard', games: ['gomoku'] })
  std = applyPatch(std, move(std, A, 112, 10))
  assert.equal(requestUndo(std, A, 20), null)
})

// ---------- 3. 四連棋 8×7 與 Pop Out 底部彈出重排 ----------

test('connect4: 7×6 threat hints, 8×7 expert board & Pop Out simultaneous 4-in-a-row tie-break', () => {
  assert.deepEqual(connect4Spec('easy'), { w: 7, h: 6, need: 4, moveMs: 25_000, hint: true, popOut: false })
  assert.deepEqual(connect4Spec('expert'), { w: 8, h: 7, need: 4, moveMs: 12_000, hint: false, popOut: true })

  // 輕鬆模式三連危急提示
  const b76 = Array<string>(42).fill('.')
  b76[5 * 7 + 0] = 'a'
  b76[5 * 7 + 1] = 'a'
  b76[5 * 7 + 2] = 'a'
  const threats = findConnect4Threats(b76.join(''), 7, 6)
  assert.ok(threats.some((t) => t.col === 3 && t.sides.includes('a')))

  // 專家模式 8×7 盤面＋底部彈出測試
  const W = 8
  const H = 7
  const g = Array<string>(W * H).fill('.')
  const put = (x: number, y: number, c: string) => { g[y * W + x] = c }

  // 構造第 3 欄彈出底子 'a' 後，雙方同時形成水平四連：
  // 原本第 6 列（底）：(0,6)='b',(1,6)='b',(2,6)='b',(3,6)='a'
  // 原本第 5 列：(3,5)='b'（彈出 (3,6) 後掉到 (3,6) 令 b 在底列連四！）
  // 原本第 5 列：(0,5)='a',(1,5)='a',(2,5)='a'；原本第 4 列：(3,4)='a'（彈出 (3,6) 後掉到 (3,5) 令 a 在第 5 列同時連四！）
  put(0, 6, 'b'); put(1, 6, 'b'); put(2, 6, 'b'); put(3, 6, 'a')
  put(0, 5, 'a'); put(1, 5, 'a'); put(2, 5, 'a'); put(3, 5, 'b')
  put(3, 4, 'a')

  const board = g.join('')
  assert.ok(canPopOut(board, W, H, 3, 'a'))
  assert.ok(!canPopOut(board, W, H, 3, 'b'))
  const popped = applyPopOut(board, W, H, 3)
  assert.equal(popped[6 * W + 3], 'b')
  assert.equal(popped[5 * W + 3], 'a')
  assert.equal(popped[4 * W + 3], '.')

  // 雙方同時四連 → 判主動彈出者 ('a') 勝！
  const res = evaluatePopOutOutcome(popped, W, H, 'a')
  assert.equal(res.winnerMark, 'a')
  assert.equal(res.winLine?.length, 4)

  // 經由 move() 執行負數 cell 彈出並正確結算單局勝負
  let m = startMatch({ difficulty: 'expert', games: ['connect4'], bestOf: 1 })
  assert.equal(current(m)!.board.length, 56)
  m = { ...m, rounds: { r0: { ...current(m)!, board, turn: A } } }
  const after = applyPatch(m, move(m, A, encodePopCell(3), 500))
  assert.equal(after.status, 'done')
  assert.equal(after.winner, A)
  assert.equal(current(after)!.lastAction?.type, 'pop')

  // 非高手模式不可底部彈出
  const easyC4 = startMatch({ difficulty: 'easy', games: ['connect4'] })
  assert.equal(move(easyC4, A, encodePopCell(0), 600), null)
})

// ---------- 4. 貓咪快手 2.0（連擊、黃金罐頭、炸彈、狂熱時間與高手假動作） ----------

test('cattap 2.0: combo multipliers, golden can, bomb reset, Fever Time x2 & expert feint', () => {
  const easyPlan = buildCatTapPlan(123, 'easy')
  assert.ok(easyPlan.length > 10)
  assert.ok(easyPlan.every((p) => p.kind !== 'bomb'), 'easy has zero bombs')
  assert.ok(easyPlan.some((p) => p.kind === 'golden'))

  const expertPlan = buildCatTapPlan(123, 'expert')
  assert.ok(expertPlan.some((p) => p.kind === 'bomb'))
  const feint = expertPlan.find((p) => p.kind === 'feint')
  assert.ok(feint && feint.altCell !== undefined && feint.altCell !== feint.cell)
  assert.equal(targetCellAt(feint!, feint!.at + 10), feint!.cell)
  assert.equal(targetCellAt(feint!, feint!.at + feint!.feintAt! + 1), feint!.altCell)

  assert.equal(comboMultiplier(0), 1)
  assert.equal(comboMultiplier(3), 2)
  assert.equal(comboMultiplier(6), 3)
  assert.equal(comboMultiplier(10), 4)
  assert.equal(isFeverTime(19_999), false)
  assert.equal(isFeverTime(CATTAP_FEVER_START_MS), true)

  // 連擊計分與狂熱雙倍
  let st = initialCatTapState()
  const cat = { id: 1, at: 1000, dur: 900, cell: 0, kind: 'cat' as const }
  for (let i = 0; i < 3; i++) st = applyCatTapHit(st, cat, 2000).state
  // 第 1 擊 +10(x1)，第 2 擊 +10(x1)，第 3 擊 combo=3 → +20(x2) = 40
  assert.equal(st.score, 40)
  assert.equal(st.combo, 3)

  // 狂熱時間拍中黃金罐頭（combo=4 → ×2，Fever ×2 → 30 × 2 × 2 = +120）
  const golden = { id: 2, at: 21_000, dur: 800, cell: 1, kind: 'golden' as const }
  const gRes = applyCatTapHit(st, golden, 21_200)
  assert.equal(gRes.delta, 120)
  assert.equal(gRes.state.score, 160)
  assert.equal(gRes.state.goldenHits, 1)

  // 誤拍炸彈扣 20 分並歸零連擊
  const bomb = { id: 3, at: 22_000, dur: 800, cell: 2, kind: 'bomb' as const }
  const bRes = applyCatTapHit(gRes.state, bomb, 22_100)
  assert.equal(bRes.delta, -20)
  assert.equal(bRes.state.score, 140)
  assert.equal(bRes.state.combo, 0)
  assert.equal(bRes.state.maxCombo, 4)
})

// ---------- 5. 貓咪彈球 2.0（同台上下對打 2D 物理、道具多球、5 球／90 秒勝負與鏡像視角） ----------

test('pinball 2.0: mirror coordinates, physics collision, multiball/powerups & win conditions', () => {
  // 鏡像座標與擋板輸入轉換互逆
  const pt = toViewPoint(90, 120, true)
  assert.deepEqual(pt, { x: PINBALL_W - 90, y: PINBALL_H - 120 })
  assert.deepEqual(toWorldPoint(pt.x, pt.y, true), { x: 90, y: 120 })
  assert.deepEqual(mapFlipperInput(true, false, false), { left: true, right: false })
  assert.deepEqual(mapFlipperInput(true, false, true), { left: false, right: true })

  // 發球、蘑菇彈性碰撞與道具觸發（Multiball + Wide）
  const s = createPinballState(99, 'standard')
  const idle = { aLeft: false, aRight: false, bLeft: false, bRight: false }
  for (let i = 0; i < 65; i++) stepPinball(s, idle, 1 / 60)
  assert.equal(s.balls.length, 1, 'ball served after countdown')

  // 球撞中央蘑菇會反彈並觸發 bumper 事件
  const b0 = s.balls[0]
  b0.x = s.bumpers[0].x
  b0.y = s.bumpers[0].y + s.bumpers[0].r + PINBALL_BALL_R - 2
  b0.vx = 0
  b0.vy = -300
  const bumpEvs = stepPinball(s, idle, 1 / 60)
  assert.ok(bumpEvs.some((e) => e.type === 'bumper'))
  assert.ok(b0.vy > 0, 'ball bounced away from bumper')

  // 觸碰 Multiball 道具增加一顆球
  s.powerup = { id: 10, kind: 'multiball', x: b0.x, y: b0.y, r: 20, ttlMs: 5000 }
  const puEvs = stepPinball(s, idle, 1 / 60)
  assert.ok(puEvs.some((e) => e.type === 'powerup' && e.powerup === 'multiball'))
  assert.equal(s.balls.length, 2)

  // 擋板寬度受 wide 道具加成
  const baseLen = getFlipperGeoms(s)[0].len
  s.effects.wideA = 5000
  assert.ok(getFlipperGeoms(s)[0].len > baseLen)

  // 攻破上方球門（y < -R）計 A 方入球，先達 5 球勝出
  s.scoreA = PINBALL_WIN_GOALS - 1
  s.balls = [{ id: 99, x: PINBALL_W / 2, y: -4, vx: 0, vy: -420, lastTouch: 'a', fireMs: 0 }]
  const goalEvs = stepPinball(s, idle, 1 / 60)
  assert.ok(goalEvs.some((e) => e.type === 'goal' && e.side === 'a'))
  assert.equal(s.scoreA, PINBALL_WIN_GOALS)
  assert.equal(s.winner, 'a')

  // 90 秒時間到：領先方勝，同分和局
  const drawState = createPinballState(12, 'expert')
  drawState.scoreA = 2
  drawState.scoreB = 2
  drawState.clockMs = PINBALL_DURATION_MS - 10
  stepPinball(drawState, idle, 1 / 60)
  assert.equal(drawState.winner, 'draw')

  // Host 快照與 Guest 平滑校正不會被舊序號回滾
  const hostSnap = serializePinball(s, 0, 1000, null)
  const guest = createPinballState(99, 'standard')
  reconcilePinball(guest, hostSnap)
  assert.equal(guest.scoreA, PINBALL_WIN_GOALS)
  assert.equal(guest.seq, hostSnap.seq)
  reconcilePinball(guest, { ...hostSnap, seq: hostSnap.seq - 1, scoreA: 0 })
  assert.equal(guest.scoreA, PINBALL_WIN_GOALS, 'stale snapshot ignored')

  // submitHeadToHeadResult 原子結算單局彈球
  const pm = startMatch({ games: ['pinball'], bestOf: 1, difficulty: 'standard' })
  const finished = applyPatch(pm, submitHeadToHeadResult(pm, A, { [A]: 5, [B]: 2 }, 9999))
  assert.equal(finished.status, 'done')
  assert.equal(finished.winner, A)
  assert.equal(submitHeadToHeadResult(finished, B, { [A]: 5, [B]: 2 }, 10000), null)
})
