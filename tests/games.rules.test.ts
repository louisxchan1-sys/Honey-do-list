// Firestore 規則＋結算測試（小遊戲）。要 Java；執行：npm run test:rules
// 用 app 同一段 gameTx code 對住模擬器行：兩人走完邀請→同意彩頭→對戰→結算、家庭隔離、結算唔重複。
import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { addDoc, collection, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, type Firestore } from 'firebase/firestore'
import { accept, current, disconnected, editStake, end, expired, move, submitScore, voteCancel, ASYNC_LIMIT_MS, type Match } from '../src/lib/games.ts'
import { createMatch, matchRef, updateMatch } from '../src/lib/gameTx.ts'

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
