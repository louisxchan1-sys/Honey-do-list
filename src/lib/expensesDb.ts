import { useEffect, useState } from 'react'
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where } from 'firebase/firestore'
import { db } from './firebase'
import { feedPet } from './data'
import { listenWithRetry } from './listen'
import { monthRange, type Expense, type ExpenseInput } from './expenses'

const expensesCol = (hid: string) => collection(db!, 'households', hid, 'expenses')

/** 某月（'YYYY-MM'）嘅支出，日期新到舊；同一日內後記嘅排前。 */
export function useExpenses(hid: string, month: string) {
  const [list, setList] = useState<{ month: string; items: Expense[] } | null>(null)
  useEffect(() => {
    if (!db || !hid) return
    const [from, to] = monthRange(month)
    const q = query(expensesCol(hid), where('date', '>=', from), where('date', '<', to), orderBy('date', 'desc'))
    return listenWithRetry((onError) =>
      onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snap) => {
          const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Expense)
          const at = (e: Expense) => e.createdAt?.toMillis() ?? Infinity
          items.sort((a, b) => b.date.localeCompare(a.date) || at(b) - at(a))
          setList({ month, items })
        },
        onError,
      ),
    )
  }, [hid, month])
  // 切月份時唔好顯示上個月嘅資料。
  return list?.month === month ? list.items : null
}

export function addExpense(hid: string, uid: string, input: ExpenseInput) {
  const write = addDoc(expensesCol(hid), { ...input, createdBy: uid, createdAt: serverTimestamp() })
  void write.then(() => feedPet(hid, 'expense'), () => {})
  return write
}

export function updateExpense(hid: string, id: string, input: ExpenseInput) {
  return updateDoc(doc(expensesCol(hid), id), { ...input })
}

export function deleteExpense(hid: string, id: string) {
  return deleteDoc(doc(expensesCol(hid), id))
}
