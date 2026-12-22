// Firestore 規則測試（想去的約會地方）。需要 Java；執行：npm run test:rules
import { after, before, beforeEach, test } from 'node:test'
import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { deleteDoc, deleteField, doc, getDoc, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore'

const HID = 'h1'
let env: RulesTestEnvironment

const place = (uid: string, over: Record<string, unknown> = {}) => ({
  name: '海邊咖啡室',
  category: 'food',
  region: 'hk',
  customRegion: '堅尼地城',
  address: '香港堅尼地城新海旁 1 號',
  sourceUrl: 'https://maps.app.goo.gl/demo123',
  placeId: null,
  lat: 22.2819,
  lng: 114.128,
  note: '日落好靚',
  status: 'want',
  wants: { [uid]: true },
  visitedDate: null,
  reviews: {},
  createdBy: uid,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  ...over,
})

const db = (uid: string) => env.authenticatedContext(uid).firestore()
const ref = (uid: string, id = 'p1') => doc(db(uid), 'households', HID, 'datePlaces', id)

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-honey',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  })
})
after(() => env.cleanup())
beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'households', HID), { members: ['a', 'b'], memberNames: { a: 'A', b: 'B' } })
    await setDoc(doc(ctx.firestore(), 'households', 'h2'), { members: ['c', 'd'], memberNames: { c: 'C', d: 'D' } })
    await setDoc(doc(ctx.firestore(), 'households', HID, 'datePlaces', 'seed'), {
      ...place('a'),
      createdAt: Timestamp.fromMillis(1),
      updatedAt: Timestamp.fromMillis(1),
    })
  })
})

test('members can create, read, edit details and delete valid date places', async () => {
  await assertSucceeds(setDoc(ref('a'), place('a')))
  await assertSucceeds(setDoc(ref('b', 'p2'), place('b', { sourceUrl: '', lat: null, lng: null })))
  await assertSucceeds(getDoc(ref('b', 'seed')))
  // 正常修改名稱、分類、地區、地址、來源網址、備註
  await assertSucceeds(updateDoc(ref('b', 'seed'), {
    name: '海邊咖啡室（二店）',
    category: 'night',
    region: 'kln',
    customRegion: '尖沙咀',
    address: '九龍尖沙咀海傍 9 號',
    sourceUrl: 'https://www.openrice.com/zh/hongkong/r-demo',
    note: '更新：改去海傍夜景位',
    updatedAt: serverTimestamp(),
  }))
  await assertSucceeds(deleteDoc(ref('b', 'seed')))
})

test('cross-household members, non-members and signed-out users cannot read or write', async () => {
  // 另一個家庭 h2 成員 c 無法讀寫或刪除 h1 嘅約會地方
  await assertFails(getDoc(ref('c', 'seed')))
  await assertFails(setDoc(ref('c'), place('c')))
  await assertFails(updateDoc(ref('c', 'seed'), { name: '入侵', updatedAt: serverTimestamp() }))
  await assertFails(deleteDoc(ref('c', 'seed')))
  // 無家庭成員 x 與未登入用戶
  await assertFails(setDoc(ref('x'), place('x')))
  await assertFails(getDoc(ref('x', 'seed')))
  const anon = env.unauthenticatedContext().firestore()
  await assertFails(getDoc(doc(anon, 'households', HID, 'datePlaces', 'seed')))
})

test('create rejects extra fields, bad values, unsafe URLs and spoofed creator/hearts', async () => {
  await assertFails(setDoc(ref('a'), place('a', { extra: 1 })))
  await assertFails(setDoc(ref('a'), place('a', { name: '' })))
  await assertFails(setDoc(ref('a'), place('a', { name: 'x'.repeat(81) })))
  await assertFails(setDoc(ref('a'), place('a', { category: 'invalid' })))
  await assertFails(setDoc(ref('a'), place('a', { region: 'mars' })))
  await assertFails(setDoc(ref('a'), place('a', { status: 'maybe' })))
  await assertFails(setDoc(ref('a'), place('a', { sourceUrl: 'javascript:alert(1)' })))
  await assertFails(setDoc(ref('a'), place('a', { createdBy: 'b' })))
  await assertFails(setDoc(ref('a'), place('a', { wants: { a: true, b: true } }))) // 建立時唔可代對方點心心
})

test('each member can only toggle their own heart and write their own review', async () => {
  // b 點亮自己心心 -> 成功
  await assertSucceeds(updateDoc(ref('b', 'seed'), { 'wants.b': true, updatedAt: serverTimestamp() }))
  // b 嘗試改 a 嘅心心 -> 失敗
  await assertFails(updateDoc(ref('b', 'seed'), { 'wants.a': deleteField(), updatedAt: serverTimestamp() }))
  // a 取消自己心心 -> 成功
  await assertSucceeds(updateDoc(ref('a', 'seed'), { 'wants.a': deleteField(), updatedAt: serverTimestamp() }))

  // b 標記已去過並寫自己簡評 -> 成功
  await assertSucceeds(updateDoc(ref('b', 'seed'), {
    status: 'visited',
    visitedDate: '2026-12-22',
    'reviews.b': { rating: 5, revisit: 'yes', comment: '海景超靚', updatedAt: 1000 },
    updatedAt: serverTimestamp(),
  }))

  // a 嘗試改寫 b 嘅簡評 -> 失敗
  await assertFails(updateDoc(ref('a', 'seed'), {
    'reviews.b': { rating: 1, revisit: 'no', comment: '竄改', updatedAt: 1001 },
    updatedAt: serverTimestamp(),
  }))

  // a 寫入無效星級 -> 失敗
  await assertFails(updateDoc(ref('a', 'seed'), {
    'reviews.a': { rating: 6, revisit: 'yes', comment: '超分', updatedAt: 1002 },
    updatedAt: serverTimestamp(),
  }))

  // a 寫入自己合法簡評 -> 成功
  await assertSucceeds(updateDoc(ref('a', 'seed'), {
    'reviews.a': { rating: 4, revisit: 'maybe', comment: '咖啡幾好飲', updatedAt: 1003 },
    updatedAt: serverTimestamp(),
  }))

  // 唔可以竄改 createdBy
  await assertFails(updateDoc(ref('b', 'seed'), { createdBy: 'b', updatedAt: serverTimestamp() }))
})
