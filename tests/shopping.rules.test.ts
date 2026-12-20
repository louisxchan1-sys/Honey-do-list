// Firestore 規則測試（購物清單）。要 Java；執行：npm run test:rules
import { after, before, beforeEach, test } from 'node:test'
import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore'

const HID = 'h1'
let env: RulesTestEnvironment

const item = (uid: string, over: Record<string, unknown> = {}) => ({
  name: '牛奶', qty: '2 盒', category: 'dairy', done: false, boughtBy: null, boughtAt: null,
  cleared: false, createdBy: uid, createdAt: serverTimestamp(), ...over,
})
const db = (uid: string) => env.authenticatedContext(uid).firestore()
const ref = (uid: string, id = 'i1') => doc(db(uid), 'households', HID, 'shopping', id)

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
    await setDoc(doc(ctx.firestore(), 'households', HID, 'shopping', 'seed'), {
      ...item('a'), createdAt: Timestamp.fromMillis(1),
    })
  })
})

test('members can create a valid item as themselves', async () => {
  await assertSucceeds(setDoc(ref('a'), item('a')))
  await assertSucceeds(setDoc(ref('b', 'i2'), item('b', { qty: '' })))
})

test('non-members and signed-out users cannot read or write', async () => {
  await assertFails(setDoc(ref('x'), item('x')))
  await assertFails(getDoc(ref('x', 'seed')))
  const anon = env.unauthenticatedContext().firestore()
  await assertFails(getDoc(doc(anon, 'households', HID, 'shopping', 'seed')))
})

test('create rejects extra fields, bad values and spoofed creator', async () => {
  await assertFails(setDoc(ref('a'), item('a', { price: 10 })))
  await assertFails(setDoc(ref('a'), item('a', { name: '' })))
  await assertFails(setDoc(ref('a'), item('a', { name: 'x'.repeat(61) })))
  await assertFails(setDoc(ref('a'), item('a', { qty: 'x'.repeat(21) })))
  await assertFails(setDoc(ref('a'), item('a', { category: 'pets' })))
  await assertFails(setDoc(ref('a'), item('b')))
  await assertFails(setDoc(ref('a'), item('a', { done: true, boughtBy: 'a', boughtAt: serverTimestamp() })))
  const { qty: _, ...noQty } = item('a')
  await assertFails(setDoc(ref('a'), noQty))
})

test('tick and untick bought; buyer must be yourself', async () => {
  const r = ref('b', 'seed')
  await assertFails(updateDoc(r, { done: true, boughtBy: 'a', boughtAt: serverTimestamp() }))
  await assertFails(updateDoc(r, { done: true, boughtBy: null, boughtAt: null }))
  await assertSucceeds(updateDoc(r, { done: true, boughtBy: 'b', boughtAt: serverTimestamp() }))
  await assertSucceeds(updateDoc(ref('a', 'seed'), { name: '豆奶' })) // 已買都可以改名，購買者唔變
  await assertFails(updateDoc(r, { done: false }))
  await assertSucceeds(updateDoc(r, { done: false, boughtBy: null, boughtAt: null }))
})

test('clear bought, readd from recent, edit; cannot spoof creator', async () => {
  const r = ref('b', 'seed')
  await assertFails(updateDoc(r, { cleared: true })) // 未買唔可以清除
  await assertSucceeds(updateDoc(r, { done: true, boughtBy: 'b', boughtAt: serverTimestamp() }))
  await assertSucceeds(updateDoc(r, { cleared: true }))
  await assertSucceeds(updateDoc(r, {
    done: false, boughtBy: null, boughtAt: null, cleared: false, createdBy: 'b', createdAt: serverTimestamp(),
  }))
  await assertFails(updateDoc(r, { createdBy: 'a' }))
  await assertFails(updateDoc(ref('a', 'seed'), { createdAt: serverTimestamp() })) // 唔可以冒認做新加入者
  await assertFails(updateDoc(r, { note: 'x' }))
  await assertSucceeds(updateDoc(r, { name: '雞蛋', qty: '', category: 'other' }))
})

test('members can delete', async () => {
  await assertSucceeds(deleteDoc(ref('b', 'seed')))
})
