// Firestore 規則測試（寵物 state）。要 Java；執行：npm run test:rules
import { after, before, beforeEach, test } from 'node:test'
import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { deleteDoc, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore'

const HID = 'h1'
let env: RulesTestEnvironment

const basePet = (over: Record<string, unknown> = {}) => ({
  fullness: 80,
  mood: 75,
  lastFedAt: 1700000000000,
  outfit: 'base',
  sick: false,
  healTasks: 0,
  ...over,
})

const db = (uid: string) => env.authenticatedContext(uid).firestore()
const ref = (uid: string, id = 'state') => doc(db(uid), 'households', HID, 'pet', id)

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
  })
})

test('members can create and update legacy pet doc without petId or name', async () => {
  await assertSucceeds(setDoc(ref('a'), basePet()))
  await assertSucceeds(updateDoc(ref('b'), { outfit: 'a', fullness: 90 }))
  await assertSucceeds(getDoc(ref('b')))
})

test('members can set valid petId and name including empty and 20-char boundary', async () => {
  await assertSucceeds(setDoc(ref('a'), basePet({ petId: 'tabby_01', name: '阿虎' })))
  await assertSucceeds(updateDoc(ref('b'), { petId: 'cat_01', name: '' }))
  await assertSucceeds(updateDoc(ref('a'), { name: '貓'.repeat(20) }))
})

test('rejects invalid petId, name longer than 20 chars, non-string name, and extra fields', async () => {
  await assertFails(setDoc(ref('a'), basePet({ petId: 'dog_01' })))
  await assertFails(setDoc(ref('a'), basePet({ petId: '' })))
  await assertFails(setDoc(ref('a'), basePet({ name: '貓'.repeat(21) })))
  await assertFails(setDoc(ref('a'), basePet({ name: 123 })))
  await assertFails(setDoc(ref('a'), basePet({ name: null })))
  await assertFails(setDoc(ref('a'), basePet({ species: 'tabby_01' })))

  await assertSucceeds(setDoc(ref('a'), basePet()))
  await assertFails(updateDoc(ref('b'), { petId: 'unknown' }))
  await assertFails(updateDoc(ref('b'), { name: 'x'.repeat(21) }))
  await assertFails(updateDoc(ref('b'), { extra: true }))
})

test('members can set valid lastSnackAt and lastPetAt while staying compatible with legacy docs', async () => {
  await assertSucceeds(setDoc(ref('a'), basePet()))
  await assertSucceeds(updateDoc(ref('b'), { lastSnackAt: 1700000100000, fullness: 100 }))
  await assertSucceeds(updateDoc(ref('a'), { lastPetAt: 1700000200000, mood: 100 }))
  await assertSucceeds(setDoc(ref('b'), basePet({ lastSnackAt: 1700000300000, lastPetAt: 1700000400000 })))
})

test('rejects non-number lastSnackAt and lastPetAt', async () => {
  await assertFails(setDoc(ref('a'), basePet({ lastSnackAt: '1700000000000' })))
  await assertFails(setDoc(ref('a'), basePet({ lastSnackAt: null })))
  await assertFails(setDoc(ref('a'), basePet({ lastSnackAt: true })))
  await assertFails(setDoc(ref('a'), basePet({ lastPetAt: '1700000000000' })))
  await assertFails(setDoc(ref('a'), basePet({ lastPetAt: null })))
  await assertFails(setDoc(ref('a'), basePet({ lastPetAt: false })))

  await assertSucceeds(setDoc(ref('a'), basePet()))
  await assertFails(updateDoc(ref('b'), { lastSnackAt: 'now' }))
  await assertFails(updateDoc(ref('b'), { lastPetAt: null }))
})

test('restricts doc id to state, blocks non-members, unauthenticated users, and delete', async () => {
  await assertFails(setDoc(ref('a', 'other'), basePet()))
  await assertSucceeds(setDoc(ref('a'), basePet()))
  await assertFails(deleteDoc(ref('a')))
  await assertFails(getDoc(ref('x')))
  await assertFails(updateDoc(ref('x'), { name: '駭客貓' }))
  const anon = env.unauthenticatedContext().firestore()
  await assertFails(getDoc(doc(anon, 'households', HID, 'pet', 'state')))
})
