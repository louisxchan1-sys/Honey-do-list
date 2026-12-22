// Firestore 規則＋結算測試（小遊戲）。要 Java；執行：npm run test:rules
// 用 app 同一段 gameTx code 對住模擬器行：兩人走完邀請→同意彩頭→對戰→結算、家庭隔離、結算唔重複。
import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { addDoc, collection, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, type Firestore } from 'firebase/firestore'
import {
  accept, current, disconnected, editStake, end, expired, klondikeCoopMove, klondikeCoopPropose, klondikeCoopRespond,
  klondikeVersusEnd, klondikeVersusMove, move, submitHeadToHeadResult, submitScore, voteCancel, ASYNC_LIMIT_MS, type Match,
} from '../src/lib/games.ts'
import {
  arenaRef, createMatch, galleryCol, galleryRef, matchRef, removeGalleryItem, saveGalleryItem, updateMatch,
  writeDrawLiveCanvas, writePinballInput, writePinballState,
} from '../src/lib/gameTx.ts'
import { createPinballState, serializePinball } from '../src/lib/pinball.ts'

const HID = 'h1'
const OTHER = 'h2'
let env: RulesTestEnvironment
const db = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-honey', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
after(() => env.cleanup())
beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'households', HID), { members: ['a', 'b'], memberNames: { a: 'A', b: 'B' } })
    await setDoc(doc(ctx.firestore(), 'households', OTHER), { members: ['c'], memberNames: { c: 'C' } })
  })
})

const read = async (hid: string, id: string) => {
  let m: Match | undefined
  await env.withSecurityRulesDisabled(async (ctx) => {
    m = { ...(await getDoc(doc(ctx.firestore(), 'households', hid, 'matches', id))).data(), id } as Match
  })
  return m!
}
const count = async (col: string, pred: (d: Record<string, unknown>, id: string) => boolean) => {
  let n = 0
  await env.withSecurityRulesDisabled(async (ctx) => {
    n = (await getDocs(collection(ctx.firestore(), 'households', HID, col))).docs.filter((d) => pred(d.data(), d.id)).length
  })
  return n
}
const gameTasks = () => count('tasks', (_, id) => id.startsWith('game_'))
const resultCards = (mid: string) => count('messages', (d, id) => d.matchId === mid && id === `game_${mid}`)

test('live gomoku: invite → agree stake → play → one result, one task for the loser', async () => {
  const id = await createMatch(db('a'), HID, 'a', 'b', { choice: 'gomoku', mode: 'live', bestOf: 3, stake: { kind: 'text', text: '洗碗' } })
  assert.equal(await count('messages', (d) => d.matchId === id), 1, 'invite card in chat')
  // b 改彩頭 → a 要再同意
  await updateMatch(db('b'), HID, id, 'b', (m) => editStake(m, 'b', { kind: 'wheel', options: ['洗碗', '倒垃圾'] }))
  await updateMatch(db('a'), HID, id, 'a', (m) => accept(m, 'a', Date.now()))
  assert.equal((await read(HID, id)).status, 'active')
  // 鎖定：開局後唔准改彩頭（直寫都唔得）
  await assertFails(updateDoc(matchRef(db('b'), HID, id), { stake: { kind: 'none' } }))

  // a 先手（第一局）連五；第二局 b 先手連五；決勝局由輸咗第二局嘅 a 揀先手。
  const play = async (first: string) => {
    const second = first === 'a' ? 'b' : 'a'
    for (let i = 0; i < 4; i++) {
      await updateMatch(db(first), HID, id, first, (m) => move(m, first, i, Date.now()))
      await updateMatch(db(second), HID, id, second, (m) => move(m, second, 13 + i, Date.now()))
    }
    await updateMatch(db(first), HID, id, first, (m) => move(m, first, 4, Date.now()))
  }
  await play('a')
  await play('b')
  const { pickFirst } = await import('../src/lib/games.ts')
  await updateMatch(db('a'), HID, id, 'a', (m) => pickFirst(m, 'a', 'a', Date.now()))
  await play('a')

  const m = await read(HID, id)
  assert.equal(m.status, 'done')
  assert.equal(m.winner, 'a')
  assert.ok(['洗碗', '倒垃圾'].includes(m.stakeResult!))
  let task: Record<string, unknown> | undefined
  await env.withSecurityRulesDisabled(async (ctx) => { task = (await getDoc(doc(ctx.firestore(), 'households', HID, 'tasks', `game_${id}`))).data() })
  assert.equal(task!.assignee, 'b')
  assert.equal(task!.title, m.stakeResult)
  assert.equal(await gameTasks(), 1)
  assert.equal(await resultCards(id), 1)
})

test('async number race: both submit at the same moment → settles once', async () => {
  const id = await createMatch(db('a'), HID, 'a', 'b', { choice: 'numrace', mode: 'async', bestOf: 3, stake: { kind: 'text', text: '買宵夜' } })
  await updateMatch(db('b'), HID, id, 'b', (m) => accept(m, 'b', Date.now()))
  for (let r = 0; r < 2; r++) {
    // 雙方同時交分（同時結算）：transaction 令其中一個重試，最後只計一次。
    await Promise.all([
      updateMatch(db('a'), HID, id, 'a', (m) => submitScore(m, 'a', 20_000, Date.now())),
      updateMatch(db('b'), HID, id, 'b', (m) => submitScore(m, 'b', 30_000, Date.now())),
    ])
  }
  const m = await read(HID, id)
  assert.equal(m.status, 'done')
  assert.equal(m.winner, 'a')
  // 重新整理／重試：再交分、再結算都唔會改
  assert.equal(await updateMatch(db('b'), HID, id, 'b', (x) => submitScore(x, 'b', 1, Date.now())), null)
  assert.equal(await updateMatch(db('a'), HID, id, 'a', (x) => (x.status === 'active' ? end(x, 'a', 'normal', Date.now()) : null)), null)
  // 就算繞過 app 直寫，完場嘅比賽、結果卡、待辦 id 都寫唔入第二次
  await assertFails(updateDoc(matchRef(db('a'), HID, id), { winner: 'b' }))
  await assertFails(setDoc(doc(db('a'), 'households', HID, 'messages', `game_${id}`), {
    from: 'a', text: '', taskId: null, matchId: id, unsent: false, reactions: {}, createdAt: serverTimestamp(),
  }))
  assert.equal(await gameTasks(), 1)
  assert.equal(await resultCards(id), 1)
})

test('double settle from the same client in parallel only writes once', async () => {
  const id = await createMatch(db('a'), HID, 'a', 'b', { choice: 'memory', mode: 'live', bestOf: 3, stake: { kind: 'text', text: '抹窗' } })
  await updateMatch(db('b'), HID, id, 'b', (m) => accept(m, 'b', 0))
  await updateMatch(db('a'), HID, id, 'a', (m) => submitScore(m, 'a', 10, 0))
  await updateMatch(db('b'), HID, id, 'b', (m) => submitScore(m, 'b', 20, 0))
  await updateMatch(db('a'), HID, id, 'a', (m) => submitScore(m, 'a', 10, 0))
  // b 最後一手：同時送三次（例如網絡重試）
  await Promise.all([1, 2, 3].map(() => updateMatch(db('b'), HID, id, 'b', (m) => submitScore(m, 'b', 20, 0))))
  assert.equal((await read(HID, id)).winner, 'a')
  assert.equal(await gameTasks(), 1)
  assert.equal(await resultCards(id), 1)
})

test('disconnect forfeit, expiry, draw and cancel record no task', async () => {
  const mk = async (choice: 'cattap' | 'numrace', mode: 'live' | 'async') => {
    const id = await createMatch(db('a'), HID, 'a', 'b', { choice, mode, bestOf: 3, stake: { kind: 'text', text: '煮飯' } })
    await updateMatch(db('b'), HID, id, 'b', (m) => accept(m, 'b', 0))
    return id
  }
  // 斷線 60 秒：留低嗰個判勝，記戰績，冇彩頭
  const f = await mk('cattap', 'live')
  const now = 1_000_000
  await updateMatch(db('a'), HID, f, 'a', (m) => (disconnected(now, now - 61_000) ? end(m, 'a', 'forfeit', now) : null))
  const fm = await read(HID, f)
  assert.deepEqual([fm.status, fm.winner, fm.endReason, fm.stakeResult], ['done', 'a', 'forfeit', null])

  // 非同步 48 小時：作廢
  const e = await mk('numrace', 'async')
  await updateMatch(db('b'), HID, e, 'b', (m) => (expired(m, m.turnAt! + ASYNC_LIMIT_MS + 1) ? end(m, null, 'expired', Date.now()) : null))
  assert.equal((await read(HID, e)).status, 'void')

  // 和局
  const d = await mk('numrace', 'async')
  for (let r = 0; r < 3; r++) {
    await updateMatch(db('a'), HID, d, 'a', (m) => submitScore(m, 'a', 5, 0))
    await updateMatch(db('b'), HID, d, 'b', (m) => submitScore(m, 'b', 5, 0))
  }
  assert.equal((await read(HID, d)).winner, 'draw')

  // 雙方同意取消
  const c = await mk('numrace', 'async')
  await updateMatch(db('a'), HID, c, 'a', (m) => voteCancel(m, 'a', 0))
  await updateMatch(db('b'), HID, c, 'b', (m) => voteCancel(m, 'b', 0))
  assert.equal((await read(HID, c)).status, 'cancelled')

  assert.equal(await gameTasks(), 0)
})

test('another household cannot read or write our matches, stats or word bank', async () => {
  const id = await createMatch(db('a'), HID, 'a', 'b', { choice: 'gomoku', mode: 'async', bestOf: 3, stake: { kind: 'none' } })
  await assertSucceeds(addDoc(collection(db('a'), 'households', HID, 'gameWords'), { word: '奶油撻', createdBy: 'a', createdAt: serverTimestamp() }))
  const c = db('c')
  await assertFails(getDoc(matchRef(c, HID, id)))
  await assertFails(getDocs(collection(c, 'households', HID, 'matches'))) // 戰績由對局計，讀唔到對局即係讀唔到戰績
  await assertFails(updateDoc(matchRef(c, HID, id), { accepted: ['a', 'c'] }))
  await assertFails(getDocs(collection(c, 'households', HID, 'gameWords')))
  await assertFails(addDoc(collection(c, 'households', HID, 'gameWords'), { word: '入侵', createdBy: 'c', createdAt: serverTimestamp() }))
  // 喺自己屋企開一場拉我哋入去都唔得（players 要等於該家成員）
  await assertFails(setDoc(doc(c, 'households', OTHER, 'matches', 'x'), {
    kind: 'versus', games: ['gomoku'], mode: 'live', bestOf: 3, players: ['c', 'a'], createdBy: 'c', stake: { kind: 'none' },
    accepted: ['c'], status: 'pending', seed: 1, round: 0, rounds: {}, turnAt: null, cancelVotes: [], winner: null,
    endReason: null, endedAt: null, stakeResult: null, score: 0, createdAt: serverTimestamp(),
  }))
  await assertFails(createMatch(c, HID, 'c', 'a', { choice: 'gomoku', mode: 'live', bestOf: 3, stake: { kind: 'none' } }))
  const anon = env.unauthenticatedContext().firestore() as unknown as Firestore
  await assertFails(getDoc(matchRef(anon, HID, id)))
  // 成員自己就讀得
  await assertSucceeds(getDoc(matchRef(db('b'), HID, id)))
  await assertSucceeds(getDocs(collection(db('b'), 'households', HID, 'gameWords')))
})

test('only members as listed players; fixed fields cannot change', async () => {
  const id = await createMatch(db('a'), HID, 'a', 'b', { choice: 'gomoku', mode: 'live', bestOf: 3, stake: { kind: 'none' } })
  const initial = (await getDoc(matchRef(db('a'), HID, id))).data()!
  for (const games of [['draw'], ['pinball'], ['cattap'], ['memory', 'memory', 'numrace']]) {
    await assertFails(addDoc(collection(db('a'), 'households', HID, 'matches'), {
      ...initial, mode: 'async', games, createdAt: serverTimestamp(),
    }))
  }
  await assertFails(updateDoc(matchRef(db('b'), HID, id), { games: ['connect4'] }))
  await assertFails(updateDoc(matchRef(db('b'), HID, id), { players: ['b', 'a'] }))
  await assertFails(updateDoc(matchRef(db('b'), HID, id), { winner: 'zzz' }))
  await assertSucceeds(updateDoc(matchRef(db('b'), HID, id), { stake: { kind: 'text', text: '按摩' }, accepted: ['b'] }))
  assert.ok(current(await read(HID, id)) === undefined)
  await assertFails(updateDoc(matchRef(db('b'), HID, id), { status: 'active', accepted: ['b', 'a'] }))
  await assertFails(updateDoc(matchRef(db('a'), HID, id), { status: 'active', accepted: ['b', 'a'], stake: { kind: 'none' } }))
  await updateMatch(db('a'), HID, id, 'a', m => accept(m, 'a', Date.now()))
  await assertFails(updateDoc(matchRef(db('a'), HID, id), { status: 'pending' }))
  await assertFails(updateDoc(matchRef(db('a'), HID, id), { stake: { kind: 'none' } }))
})

test('arcade 2.0: single-game (bestOf=1), locked difficulty, legacy v1 doc & pinball arena isolation', async () => {
  // 1. 單局快玩＋難度鎖定＋結算只派一次彩頭待辦
  const pid = await createMatch(db('a'), HID, 'a', 'b', {
    choice: 'pinball', mode: 'live', bestOf: 1, difficulty: 'expert', stake: { kind: 'text', text: '按摩肩頸' },
  })
  // 開局前後皆不可竄改難度
  await assertFails(updateDoc(matchRef(db('b'), HID, pid), { difficulty: 'easy' }))
  await updateMatch(db('b'), HID, pid, 'b', (m) => accept(m, 'b', Date.now()))
  await assertFails(updateDoc(matchRef(db('a'), HID, pid), { difficulty: 'easy' }))

  // 2. 彈球 arena 權限：Host(a) 寫 state，各自只寫自己的 input_<uid>，外家(c) 不可讀寫
  const snap = serializePinball(createPinballState(7, 'expert'), 0, Date.now(), null)
  await assertSucceeds(writePinballState(db('a'), HID, pid, snap))
  await assertFails(writePinballState(db('b'), HID, pid, snap)) // Guest 不可寫 state
  await assertSucceeds(writePinballInput(db('a'), HID, pid, 'a', { r: 0, left: true, right: false, ts: Date.now() }))
  await assertSucceeds(writePinballInput(db('b'), HID, pid, 'b', { r: 0, left: false, right: true, ts: Date.now() }))
  await assertFails(writePinballInput(db('b'), HID, pid, 'a', { r: 0, left: true, right: true, ts: Date.now() }))
  await assertFails(getDoc(arenaRef(db('c'), HID, pid, 'state')))
  await assertFails(writePinballInput(db('c'), HID, pid, 'c', { r: 0, left: true, right: false, ts: Date.now() }))

  // 3. 雙方同時提交彈球最終比分 → 僅結算一次、只建一張彩頭待辦
  await Promise.all([
    updateMatch(db('a'), HID, pid, 'a', (m) => submitHeadToHeadResult(m, 'a', { a: 5, b: 3 }, Date.now())),
    updateMatch(db('b'), HID, pid, 'b', (m) => submitHeadToHeadResult(m, 'b', { a: 5, b: 3 }, Date.now())),
  ])
  const doneMatch = await read(HID, pid)
  assert.equal(doneMatch.status, 'done')
  assert.equal(doneMatch.winner, 'a')
  assert.equal(doneMatch.difficulty, 'expert')
  assert.equal(await gameTasks(), 1)
  assert.equal(await resultCards(pid), 1)
  // 完場後禁止再寫 arena
  await assertFails(writePinballState(db('a'), HID, pid, snap))

  // 4. 舊版 v1 紀錄（無 difficulty 欄位）仍可正常讀取與更新結算
  const v1Id = 'legacy_v1_match'
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'households', HID, 'matches', v1Id), {
      kind: 'versus', games: ['numrace'], mode: 'async', bestOf: 3, players: ['a', 'b'], createdBy: 'a',
      stake: { kind: 'none' }, accepted: ['a', 'b'], status: 'active', seed: 10, round: 0,
      rounds: { r0: { game: 'numrace', first: null, pickBy: null, turn: null, board: '', last: -1, moveAt: 0, scores: {}, winner: null } },
      turnAt: Date.now(), cancelVotes: [], winner: null, endReason: null, endedAt: null, stakeResult: null, score: 0,
      hb: {}, live: {}, createdAt: serverTimestamp(),
    })
  })
  await assertSucceeds(updateMatch(db('a'), HID, v1Id, 'a', (m) => submitScore(m, 'a', 12000, Date.now())))
})

test('arcade 2.0 batch 2: Couple Gallery household isolation, validation & draw live canvas rules', async () => {
  // 1. 同家庭成員可收藏、互讀與刪除雙人畫廊作品
  const draft = {
    word: '菠蘿包',
    difficulty: 'easy' as const,
    drawer: 'a',
    guesser: 'b',
    guessedCorrect: true,
    opsJson: '{"v":2,"ops":[{"t":"f","c":4,"x":80,"y":80,"ms":10}]}',
    thumb: 'data:image/png;base64,iVBORw0KGgo=',
    matchId: 'coop_1',
    roundIdx: 0,
  }
  const gid = await assertSucceeds(saveGalleryItem(db('a'), HID, 'a', draft))
  await assertSucceeds(getDoc(galleryRef(db('b'), HID, gid)))
  await assertSucceeds(getDocs(galleryCol(db('b'), HID)))

  // 2. 跨家庭 (c) 與未登入 (anon) 嚴格禁止讀、列表、寫入或刪除
  const c = db('c')
  const anon = env.unauthenticatedContext().firestore() as unknown as Firestore
  await assertFails(getDoc(galleryRef(c, HID, gid)))
  await assertFails(getDocs(galleryCol(c, HID)))
  await assertFails(saveGalleryItem(c, HID, 'c', { ...draft, roundIdx: 1 }))
  await assertFails(removeGalleryItem(c, HID, gid))
  await assertFails(getDoc(galleryRef(anon, HID, gid)))
  await assertFails(removeGalleryItem(anon, HID, gid))

  // 3. 規則欄位防護：偽造 savedBy、無效難度、缺欄皆拒絕
  await assertFails(setDoc(galleryRef(db('a'), HID, 'forged'), {
    ...draft, savedBy: 'b', createdAt: serverTimestamp(),
  }))
  await assertFails(setDoc(galleryRef(db('a'), HID, 'bad_diff'), {
    ...draft, difficulty: 'impossible', savedBy: 'a', createdAt: serverTimestamp(),
  }))

  // 同家庭另一成員 (b) 可正常刪除作品
  await assertSucceeds(removeGalleryItem(db('b'), HID, gid))

  // 4. 你畫我猜即時畫布串流（arena/canvas）：進行中同家庭可寫讀，跨家庭拒絕，完場鎖定
  const did = await createMatch(db('a'), HID, 'a', 'b', {
    choice: 'draw', mode: 'live', bestOf: 5, difficulty: 'expert', stake: { kind: 'none' },
  })
  await updateMatch(db('b'), HID, did, 'b', (m) => accept(m, 'b', Date.now()))
  await assertSucceeds(writeDrawLiveCanvas(db('a'), HID, did, {
    r: 0, opsJson: '{"v":2,"ops":[{"t":"f","c":2,"x":50,"y":50,"ms":0}]}', by: 'a', ts: Date.now(),
  }))
  await assertSucceeds(getDoc(arenaRef(db('b'), HID, did, 'canvas')))
  await assertFails(getDoc(arenaRef(c, HID, did, 'canvas')))
  await assertFails(writeDrawLiveCanvas(c, HID, did, {
    r: 0, opsJson: '{"v":2,"ops":[]}', by: 'c', ts: Date.now(),
  }))
  // 偽造 by 亦拒絕
  await assertFails(writeDrawLiveCanvas(db('b'), HID, did, {
    r: 0, opsJson: '{"v":2,"ops":[]}', by: 'a', ts: Date.now(),
  }))
})

test('klondike rules: same-household versus & coop play, moveSeq guard, idempotent settle & cross-household isolation', async () => {
  // 1. 同牌序對戰：開局、難度與彩頭鎖定、雙方移動、卡局結算與單一彩頭待辦（防重複結算）
  const vid = await assertSucceeds(createMatch(db('a'), HID, 'a', 'b', {
    choice: 'klondike', kind: 'versus', mode: 'live', bestOf: 1, difficulty: 'expert', stake: { kind: 'text', text: '煮宵夜' },
  }))
  await assertSucceeds(updateMatch(db('b'), HID, vid, 'b', (m) => accept(m, 'b', Date.now())))
  await assertFails(updateDoc(matchRef(db('a'), HID, vid), { difficulty: 'easy' }))
  await assertFails(updateDoc(matchRef(db('b'), HID, vid), { stake: { kind: 'none' } }))

  // 雙方各自抽牌、A 宣告結束並領先、B 並發重複結束 → 僅結算一次且只建一張彩頭待辦
  await assertSucceeds(updateMatch(db('a'), HID, vid, 'a', (m) => klondikeVersusMove(m, 'a', { type: 'draw' }, Date.now())))
  await assertSucceeds(updateMatch(db('a'), HID, vid, 'a', (m) => klondikeVersusEnd(m, 'a', Date.now())))
  await Promise.all([
    updateMatch(db('b'), HID, vid, 'b', (m) => klondikeVersusEnd(m, 'b', Date.now() + 100)),
    updateMatch(db('b'), HID, vid, 'b', (m) => klondikeVersusEnd(m, 'b', Date.now() + 100)),
  ])
  const vm = await read(HID, vid)
  assert.equal(vm.status, 'done')
  assert.equal(await resultCards(vid), 1)
  // 完局後鎖定不可再改
  await assertFails(updateDoc(matchRef(db('a'), HID, vid), { winner: 'b' }))

  // 2. 共用一局合作清牌：kind='coop', games=['klondike']，禁止設彩頭，moveSeq 防覆蓋，互認結束不派彩頭
  await assertFails(setDoc(doc(db('a'), 'households', HID, 'matches', 'bad_coop_stake'), {
    kind: 'coop', games: ['klondike'], mode: 'live', bestOf: 1, difficulty: 'easy', players: ['a', 'b'], createdBy: 'a',
    stake: { kind: 'text', text: '不可有彩頭' }, accepted: ['a'], status: 'pending', seed: 1, round: 0, rounds: {},
    turnAt: null, cancelVotes: [], winner: null, endReason: null, endedAt: null, stakeResult: null, score: 0,
    hb: {}, live: {}, createdAt: serverTimestamp(),
  }))

  const cid = await assertSucceeds(createMatch(db('a'), HID, 'a', 'b', {
    choice: 'klondike', kind: 'coop', mode: 'live', bestOf: 1, difficulty: 'easy', stake: { kind: 'none' },
  }))
  await assertSucceeds(updateMatch(db('b'), HID, cid, 'b', (m) => accept(m, 'b', Date.now())))
  // 同時以 expectedSeq=0 操作 → 只有一方成功，另一方被拒絕返回 null，moveSeq 恰為 1
  const [rA, rB] = await Promise.all([
    updateMatch(db('a'), HID, cid, 'a', (m) => klondikeCoopMove(m, 'a', { type: 'draw' }, 0, Date.now())),
    updateMatch(db('b'), HID, cid, 'b', (m) => klondikeCoopMove(m, 'b', { type: 'draw' }, 0, Date.now())),
  ])
  assert.equal([rA, rB].filter(Boolean).length, 1, 'exactly one concurrent coop move succeeds for same moveSeq')
  assert.equal(current(await read(HID, cid))!.klondike!.coop!.moveSeq, 1)

  // 雙方互認結束合作局 → 純合作無勝負、無彩頭
  await assertSucceeds(updateMatch(db('a'), HID, cid, 'a', (m) => klondikeCoopPropose(m, 'a', 'end', Date.now())))
  await assertSucceeds(updateMatch(db('b'), HID, cid, 'b', (m) => klondikeCoopRespond(m, 'b', true, Date.now())))
  const cm = await read(HID, cid)
  assert.equal(cm.status, 'done')
  assert.equal(cm.winner, null)
  assert.equal(cm.stakeResult, null)

  // 3. 跨家庭 (c) 與未登入 (anon) 嚴格隔離
  const c = db('c')
  const anon = env.unauthenticatedContext().firestore() as unknown as Firestore
  await assertFails(getDoc(matchRef(c, HID, vid)))
  await assertFails(getDoc(matchRef(c, HID, cid)))
  await assertFails(updateDoc(matchRef(c, HID, cid), { score: 999 }))
  await assertFails(getDoc(matchRef(anon, HID, cid)))
  await assertFails(createMatch(c, HID, 'c', 'a', {
    choice: 'klondike', kind: 'coop', mode: 'live', bestOf: 1, difficulty: 'easy', stake: { kind: 'none' },
  }))
})
