// Honey-do Arcade 2.0 批次二完整單元測試：記憶翻牌三檔＋功能卡＋連對、數字競速三檔＋逆序／奇偶／心算、你畫我猜 Flood Fill／Undo-Redo／筆觸回放／三級詞庫／雙人畫廊驗證。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  accept, current, memoryClearPeek, memoryFlip, memoryPeekPick, memoryStepTimeout, stakeTask, waitingOn,
  type Match, type MatchPatch,
} from './games.ts'
import {
  FACE_PEEK, FACE_SWAP, MEMORY_CONFIG, MEMORY_PEEK_MS, buildMemoryDeckV2, createMemoryState, memoryComboMultiplier,
} from './memory.ts'
import {
  applyNumRaceTap, buildNumRacePlan, comboChargePct, evalMathPrompt, initialNumRaceState,
} from './numrace.ts'
import {
  DRAW_DIFFICULTY_CONFIG, DRAW_PALETTE, DRAW_WORDS, GALLERY_MAX_OPS_CHARS,
  buildDrawHint, buildGuessTiles, canRedoDraw, canUndoDraw, createDrawHistory, decodeStrokePoints,
  drawTotalDurationMs, encodeStrokePoints, floodFillImageData, galleryDocId, parseDrawPayload,
  pickDrawChoices, pushDrawOp, redoDrawOp, serializeDrawOps, sprayDots, undoDrawOp, validateGalleryDraft,
  type DrawOp,
} from './draw.ts'

const A = 'alice'
const B = 'bob'

const makeMatch = (over: Partial<Match> = {}): Match => ({
  id: 'm_b2',
  kind: 'versus',
  games: ['memory'],
  mode: 'live',
  bestOf: 1,
  difficulty: 'standard',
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
  const m = makeMatch(over)
  return applyPatch(m, accept(m, B, 1000))
}

// ---------- 1. 記憶翻牌 2.0：三檔難度、連對續翻、貓眼透視、搗蛋換位與限時 ----------

test('memory 2.0: three difficulty decks & deterministic seeding', () => {
  const easy = buildMemoryDeckV2(99, 'easy')
  assert.equal(easy.length, 12)
  assert.ok(!easy.includes(FACE_PEEK) && !easy.includes(FACE_SWAP))

  const std = buildMemoryDeckV2(99, 'standard')
  assert.equal(std.length, 16)
  assert.equal(std.filter((x) => x === FACE_PEEK).length, 2)
  assert.ok(!std.includes(FACE_SWAP))

  const exp = buildMemoryDeckV2(99, 'expert')
  assert.equal(exp.length, 20)
  assert.equal(exp.filter((x) => x === FACE_PEEK).length, 2)
  assert.equal(exp.filter((x) => x === FACE_SWAP).length, 2)
  assert.deepEqual(exp, buildMemoryDeckV2(99, 'expert'))

  assert.equal(memoryComboMultiplier(1), 1)
  assert.equal(memoryComboMultiplier(2), 2)
  assert.equal(memoryComboMultiplier(3), 3)
  assert.equal(memoryComboMultiplier(4), 4)
  assert.equal(memoryComboMultiplier(7), 4)
})

test('memory 2.0: live/async streak continuation, combo scoring, peek card, swap card & timeout', () => {
  // 高手局同時測試貓眼透視、搗蛋換位、連對倍率、超時交棒與最終結算
  let m = startMatch({ games: ['memory'], difficulty: 'expert', mode: 'live', bestOf: 1, seed: 555 })
  const initial = createMemoryState(m.seed, 'expert', [A, B], A, 1000)

  const pairOf = (cards: number[], face: number): [number, number] => {
    const idxs = cards.flatMap((v, i) => (v === face ? [i] : []))
    assert.equal(idxs.length, 2)
    return [idxs[0], idxs[1]]
  }

  // 1) A 先配對「貓眼透視」→ 得 15×1=15 分、保持 A 回合、進入 pendingPeek
  const [p1, p2] = pairOf(initial.cards, FACE_PEEK)
  m = applyPatch(m, memoryFlip(m, A, p1, 1100))
  assert.deepEqual(waitingOn(m), [A])
  assert.equal(memoryFlip(m, B, p2, 1150), null, 'opponent cannot flip on A turn')
  m = applyPatch(m, memoryFlip(m, A, p2, 1200))
  let mem = current(m)!.mem!
  assert.equal(mem.scores[A], 15)
  assert.equal(mem.turn, A, 'match keeps turn')
  assert.equal(mem.combo, 1)
  assert.ok(mem.pendingPeek && mem.pendingPeek.by === A && mem.pendingPeek.until === 0)

  // 透視選擇期間不可直接翻普通牌，選滿兩張後啟動 1.5 秒透視窗
  const closed = mem.cards.map((_, i) => i).filter((i) => !(String(i) in mem.matched))
  assert.equal(memoryFlip(m, A, closed[0], 1250), null, 'must finish or skip peek first')
  m = applyPatch(m, memoryPeekPick(m, A, closed[0], 1300))
  assert.equal(current(m)!.mem!.pendingPeek!.until, 0)
  m = applyPatch(m, memoryPeekPick(m, A, closed[1], 1400))
  assert.equal(current(m)!.mem!.pendingPeek!.until, 1400 + MEMORY_PEEK_MS)
  m = applyPatch(m, memoryClearPeek(m, A, 1400 + MEMORY_PEEK_MS))
  assert.equal(current(m)!.mem!.pendingPeek, null)

  // 2) A 接著連對配對「搗蛋換位」→ combo=2 (×2) 得 15×2=30 分（累計 45），且交換兩張未翻卡！
  const beforeSwapCards = [...current(m)!.mem!.cards]
  const [s1, s2] = pairOf(beforeSwapCards, FACE_SWAP)
  m = applyPatch(m, memoryFlip(m, A, s1, 3100))
  m = applyPatch(m, memoryFlip(m, A, s2, 3200))
  mem = current(m)!.mem!
  assert.equal(mem.scores[A], 45)
  assert.equal(mem.combo, 2)
  assert.ok(mem.lastSwap, 'swap triggered')
  const { a: swA, b: swB } = mem.lastSwap!
  assert.notEqual(swA, swB)
  assert.equal(mem.cards[swA], beforeSwapCards[swB])
  assert.equal(mem.cards[swB], beforeSwapCards[swA])
  // 多重集合守恆
  assert.deepEqual([...mem.cards].sort((x, y) => x - y), [...beforeSwapCards].sort((x, y) => x - y))

  // 3) A 翻錯一對 → combo 歸零、記錄 lastMismatch、交棒給 B
  const rem = mem.cards.map((_, i) => i).filter((i) => !(String(i) in mem.matched))
  const firstIdx = rem[0]
  const diffIdx = rem.find((i) => mem.cards[i] !== mem.cards[firstIdx])!
  m = applyPatch(m, memoryFlip(m, A, firstIdx, 3400))
  m = applyPatch(m, memoryFlip(m, A, diffIdx, 3500))
  mem = current(m)!.mem!
  assert.equal(mem.combo, 0)
  assert.equal(mem.turn, B)
  assert.deepEqual(mem.lastMismatch!.pair, [firstIdx, diffIdx])
  assert.deepEqual(waitingOn(m), [B])

  // 4) B 在高手局超過 12 秒未完成步驟 → 超時自動交棒回 A
  const stepAt = mem.stepAt
  assert.equal(memoryStepTimeout(m, B, stepAt + MEMORY_CONFIG.expert.turnLimitMs - 10), null)
  m = applyPatch(m, memoryStepTimeout(m, B, stepAt + MEMORY_CONFIG.expert.turnLimitMs + 10))
  assert.equal(current(m)!.mem!.turn, A)

  // 5) A 清光剩餘所有配對 → 觸發 ×3／×4 連對倍率並正確結算勝負與彩頭
  let t = stepAt + 20_000
  while (m.status === 'active') {
    const cur = current(m)!.mem!
    const left = cur.cards.map((_, i) => i).filter((i) => !(String(i) in cur.matched))
    const targetFace = cur.cards[left[0]]
    const mate = left.find((i) => i !== left[0] && cur.cards[i] === targetFace)!
    m = applyPatch(m, memoryFlip(m, A, left[0], t++))
    m = applyPatch(m, memoryFlip(m, A, mate, t++))
  }
  assert.equal(m.status, 'done')
  assert.equal(m.winner, A)
  assert.ok((current(m)!.mem!.maxCombo[A] ?? 0) >= 4)
  assert.equal(stakeTask(m)!.assignee, B)

  // 非同步輕鬆模式（4×3）亦支援輪流續玩
  let asyncMem = startMatch({ games: ['memory'], difficulty: 'easy', mode: 'async', bestOf: 1, seed: 12 })
  asyncMem = applyPatch(asyncMem, memoryFlip(asyncMem, A, 0, 500))
  assert.equal(current(asyncMem)!.mem!.cards.length, 12)
  assert.deepEqual(waitingOn(asyncMem), [A])
})

// ---------- 2. 數字競速 2.0：三檔難度、逆序、雙色奇偶交替、心算目標與罰秒 ----------

test('numrace 2.0: three difficulty plans, expert variants & deterministic fairness', () => {
  const easy = buildNumRacePlan(42, 'easy')
  assert.equal(easy.gridSize, 4)
  assert.equal(easy.total, 16)
  assert.equal(easy.cells.length, 16)
  assert.deepEqual(easy.steps.map((s) => s.target), Array.from({ length: 16 }, (_, i) => i + 1))

  const std = buildNumRacePlan(42, 'standard')
  assert.equal(std.gridSize, 5)
  assert.equal(std.total, 25)
  assert.equal(std.colorNoise, true)
  assert.equal(std.breathe, true)

  const exp = buildNumRacePlan(42, 'expert')
  assert.deepEqual(exp, buildNumRacePlan(42, 'expert'), 'same seed gives identical expert plan')
  assert.equal(exp.total, 25)
  // 1–25 每個數字恰出現一次
  const sortedTargets = [...exp.steps.map((s) => s.target)].sort((a, b) => a - b)
  assert.deepEqual(sortedTargets, Array.from({ length: 25 }, (_, i) => i + 1))

  // 第 1 段（0..7）：逆序 25 → 18
  assert.deepEqual(exp.steps.slice(0, 8).map((s) => s.target), [25, 24, 23, 22, 21, 20, 19, 18])
  assert.ok(exp.steps.slice(0, 8).every((s) => s.variant === 'desc'))

  // 第 2 段（8..16）：雙色奇偶嚴格交替
  const paritySlice = exp.steps.slice(8, 17)
  assert.ok(paritySlice.every((s) => s.variant === 'parity' && (s.parity === 'odd' || s.parity === 'even')))
  for (let i = 1; i < paritySlice.length; i++) {
    assert.notEqual(paritySlice[i].parity, paritySlice[i - 1].parity, 'must alternate odd/even')
  }

  // 第 3 段（17..24）：心算目標題，每題算式結果精確等於目標值
  const mathSlice = exp.steps.slice(17, 25)
  assert.equal(mathSlice.length, 8)
  for (const s of mathSlice) {
    assert.equal(s.variant, 'math')
    assert.match(s.prompt, /[+−×]/)
    assert.equal(evalMathPrompt(s.prompt), s.target)
  }

  // 互動計分：連擊充能、錯按罰秒、完場精算
  let st = initialNumRaceState()
  const wrongTap = applyNumRaceTap(st, exp, 1, 500)
  assert.equal(wrongTap.hit, false)
  assert.equal(wrongTap.state.errors, 1)
  assert.equal(wrongTap.state.penaltyMs, 2500)
  assert.equal(wrongTap.state.combo, 0)
  st = wrongTap.state

  for (let i = 0; i < exp.steps.length; i++) {
    const res = applyNumRaceTap(st, exp, exp.steps[i].target, 1000 + i * 200)
    assert.equal(res.hit, true)
    st = res.state
  }
  assert.equal(st.finished, true)
  assert.equal(st.maxCombo, 25)
  assert.equal(comboChargePct(st.combo), 100)
  assert.equal(st.finalMs, 1000 + 24 * 200 + 2500)
})

// ---------- 3. 你畫我猜 2.0：Flood Fill、Undo/Redo、筆觸回放序列化、三級詞庫與雙人畫廊驗證 ----------

test('draw 2.0: flood fill respects closed boundaries and ignores same-color / out-of-bounds', () => {
  // 10×10 空白畫布，中央 (2..7, 2..7) 畫黑色邊框，測試從 (4,4) 填紅色不滲漏到邊框外
  const W = 10
  const H = 10
  const data = new Uint8ClampedArray(W * H * 4)
  for (let i = 0; i < W * H; i++) {
    data[i * 4] = 255; data[i * 4 + 1] = 255; data[i * 4 + 2] = 255; data[i * 4 + 3] = 255
  }
  const setPx = (x: number, y: number, r: number, g: number, b: number) => {
    const p = (y * W + x) * 4
    data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = 255
  }
  for (let x = 2; x <= 7; x++) { setPx(x, 2, 0, 0, 0); setPx(x, 7, 0, 0, 0) }
  for (let y = 2; y <= 7; y++) { setPx(2, y, 0, 0, 0); setPx(7, y, 0, 0, 0) }

  const filled = floodFillImageData(data, W, H, 4, 4, '#e04f47', 20)
  assert.equal(filled, 16, '4×4 inner region filled')
  // 內部 (5,5) 應變為紅色 #e04f47 (224, 79, 71)
  assert.equal(data[(5 * W + 5) * 4], 224)
  assert.equal(data[(5 * W + 5) * 4 + 1], 79)
  // 外部 (0,0) 應仍維持白色
  assert.equal(data[0], 255)
  assert.equal(data[1], 255)
  // 同色重填與越界回傳 0
  assert.equal(floodFillImageData(data, W, H, 4, 4, '#e04f47', 20), 0)
  assert.equal(floodFillImageData(data, W, H, -1, 4, '#3ca6c4', 20), 0)
})

test('draw 2.0: undo/redo history, compact replay payload, v1 compat & spray determinism', () => {
  assert.equal(DRAW_PALETTE.length, 12)
  const pts: [number, number, number][] = [[10, 20, 0], [22, 30, 40], [45, 52, 95]]
  assert.deepEqual(decodeStrokePoints(encodeStrokePoints(pts)), pts)

  const op1: DrawOp = { t: 'p', c: 0, w: 1, d: encodeStrokePoints(pts) }
  const op2: DrawOp = { t: 'm', c: 4, w: 2, d: encodeStrokePoints([[50, 50, 120], [80, 90, 220]]) }
  const op3: DrawOp = { t: 'f', c: 6, x: 100, y: 100, ms: 340 }
  const op4: DrawOp = { t: 's', c: 9, w: 3, d: encodeStrokePoints([[140, 140, 500]]) }

  let h = createDrawHistory()
  assert.equal(canUndoDraw(h), false)
  h = pushDrawOp(h, op1)
  h = pushDrawOp(h, op2)
  h = pushDrawOp(h, op3)
  assert.equal(h.present.length, 3)
  h = undoDrawOp(h)
  assert.equal(h.present.length, 2)
  assert.equal(canRedoDraw(h), true)
  h = redoDrawOp(h)
  assert.equal(h.present.length, 3)
  h = undoDrawOp(h)
  h = pushDrawOp(h, op4)
  assert.equal(canRedoDraw(h), false, 'push clears future branch')
  assert.equal(h.present.length, 3)

  const serialized = serializeDrawOps(h.present)
  const parsed = parseDrawPayload(serialized)
  assert.deepEqual(parsed, h.present)
  assert.equal(drawTotalDurationMs(parsed), 500)

  // 超大筆觸自動瘦身壓縮在指定字元上限內
  const giantPts: [number, number, number][] = Array.from({ length: 1200 }, (_, i) => [i % 300, (i * 3) % 300, i * 10])
  const hugeJson = serializeDrawOps([{ t: 'p', c: 0, w: 0, d: encodeStrokePoints(giantPts) }], 6000)
  assert.ok(hugeJson.length <= 6000)

  // 向下兼容 v1 舊版筆跡格式
  const legacy = parseDrawPayload(JSON.stringify([[[0, 0, 0], [500, 500, 100]]]))
  assert.equal(legacy.length, 1)
  assert.equal(legacy[0].t, 'p')

  // 噴霧點陣具確定性
  assert.deepEqual(sprayDots(2, 5, 12), sprayDots(2, 5, 12))
})

test('draw 2.0: three-tier word bank (incl. HK slang), hints & Couple Gallery validation', () => {
  assert.equal(DRAW_DIFFICULTY_CONFIG.easy.timeSec, 90)
  assert.equal(DRAW_DIFFICULTY_CONFIG.easy.maxHints, 2)
  assert.equal(DRAW_DIFFICULTY_CONFIG.standard.timeSec, 75)
  assert.equal(DRAW_DIFFICULTY_CONFIG.standard.maxHints, 1)
  assert.equal(DRAW_DIFFICULTY_CONFIG.expert.timeSec, 60)
  assert.equal(DRAW_DIFFICULTY_CONFIG.expert.maxHints, 0)

  // 高手詞庫含成語及港式地道詞／潮語
  const expertWords = DRAW_WORDS.expert.map((w) => w.word)
  assert.ok(expertWords.includes('畫蛇添足'))
  assert.ok(expertWords.includes('食花生') && expertWords.includes('放飛機') && expertWords.includes('佛系'))

  // 自訂詞庫合併抽取且無重複
  const picks = pickDrawChoices(77, 'easy', ['奶油撻'], 3)
  assert.equal(picks.length, 3)
  assert.equal(new Set(picks.map((p) => p.word)).size, 3)

  // 提示依難度分級
  assert.match(buildDrawHint('菠蘿包', 'easy', 1) ?? '', /分類：港式美食/)
  assert.match(buildDrawHint('菠蘿包', 'easy', 2) ?? '', /首字「菠」/)
  assert.equal(buildDrawHint('畫蛇添足', 'expert', 1), null)

  // 打亂字格涵蓋四字成語
  const tiles = buildGuessTiles('畫蛇添足', 9)
  assert.ok(tiles.length >= 8)
  for (const ch of '畫蛇添足') assert.ok(tiles.includes(ch))

  // 雙人畫廊資料驗證
  assert.equal(galleryDocId('m9', 2), 'm9_r2')
  const valid = {
    word: '菠蘿包',
    difficulty: 'easy' as const,
    drawer: A,
    guesser: B,
    guessedCorrect: true,
    opsJson: '{"v":2,"ops":[{"t":"f","c":3,"x":10,"y":10,"ms":0}]}',
    thumb: 'data:image/webp;base64,AAAA',
    matchId: 'm9',
    roundIdx: 2,
  }
  assert.equal(validateGalleryDraft(valid), null)
  assert.ok(validateGalleryDraft({ ...valid, word: '' }))
  assert.ok(validateGalleryDraft({ ...valid, opsJson: 'x'.repeat(GALLERY_MAX_OPS_CHARS + 1) }))
  assert.ok(validateGalleryDraft({ ...valid, roundIdx: 12 }))
})
