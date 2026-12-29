import { useEffect, useState } from 'react'
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore'
import { db } from './firebase'
import { feedPet } from './data'
import { listenWithRetry } from './listen'
import { notifyShopping } from './push'
import { clearPlan, type ShopInput, type ShopItem } from './shopping'

const shoppingCol = (hid: string) => collection(db!, 'households', hid, 'shopping')

/** 成張購物清單（包括「最近買過」），null = 載入中。 */
export function useShopping(hid: string) {
  const [items, setItems] = useState<ShopItem[] | null>(null)
  useEffect(() => {
    if (!db || !hid) return
    return listenWithRetry((onError) =>
      onSnapshot(
        shoppingCol(hid),
        (snap) => setItems(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ShopItem)),
        onError,
      ),
    )
  }, [hid])
  return items
}

const fresh = (uid: string) => ({
  done: false, boughtBy: null, boughtAt: null, cleared: false, createdBy: uid, createdAt: serverTimestamp(),
})

/** 加入一項；伺服器確認寫入後先排隊通知對方（1 分鐘內合併）。 */
export function addShopItem(hid: string, uid: string, input: ShopInput) {
  const ref = doc(shoppingCol(hid))
  return setDoc(ref, { ...input, ...fresh(uid) }).then(() => notifyShopping(hid, ref.id))
}

/** 「最近買過」一撳重新加入：同一份文件放返入清單，當係新加。 */
export function readdShopItem(hid: string, uid: string, id: string) {
  return updateDoc(doc(shoppingCol(hid), id), fresh(uid)).then(() => notifyShopping(hid, id))
}

export function setBought(hid: string, uid: string, id: string, done: boolean) {
  const write = updateDoc(doc(shoppingCol(hid), id), done
    ? { done: true, boughtBy: uid, boughtAt: serverTimestamp() }
    : { done: false, boughtBy: null, boughtAt: null })
  if (done) void write.then(() => feedPet(hid, 'shopping'), () => {})
  return write
}

export function deleteShopItem(hid: string, id: string) {
  return deleteDoc(doc(shoppingCol(hid), id))
}

export function clearBought(hid: string, items: ShopItem[]) {
  const { clear, remove } = clearPlan(items)
  const batch = writeBatch(db!)
  for (const id of clear) batch.update(doc(shoppingCol(hid), id), { cleared: true })
  for (const id of remove) batch.delete(doc(shoppingCol(hid), id))
  return batch.commit()
}

export function updateShopItem(hid: string, id: string, input: ShopInput) {
  return updateDoc(doc(shoppingCol(hid), id), { ...input })
}
