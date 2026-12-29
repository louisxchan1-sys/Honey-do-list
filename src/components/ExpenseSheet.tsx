import { useState, type FormEvent } from 'react'
import { CATEGORIES, amountInput, parseAmount, type Category, type Expense, type ExpenseInput } from '../lib/expenses'
import { todayISO } from '../lib/dates'
import { useEscape } from '../lib/useEscape'

interface Props {
  expense: Expense | null // null = 新支出
  onSave: (input: ExpenseInput) => void
  onDelete?: () => void
  onClose: () => void
}

export function ExpenseSheet({ expense, onSave, onDelete, onClose }: Props) {
  const [amount, setAmount] = useState(expense ? amountInput(expense.amount) : '')
  const [category, setCategory] = useState<Category>(expense?.category ?? 'food')
  const [note, setNote] = useState(expense?.note ?? '')
  const [date, setDate] = useState(expense?.date ?? todayISO())
  const [confirming, setConfirming] = useState(false)

  useEscape(onClose)

  const cents = parseAmount(amount)
  const amountBad = amount.trim() !== '' && cents === null
  const canSave = cents !== null && /^\d{4}-\d{2}-\d{2}$/.test(date)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!canSave) return
    onSave({ amount: cents, category, note: note.trim(), date })
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form className="sheet" role="dialog" aria-modal="true" aria-label={expense ? '修改支出' : '新增支出'} onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="sheet-handle" />
        <h2>{expense ? '修改支出' : '新增支出'}</h2>

        <input className="field big" inputMode="decimal" placeholder="金額，例如 12.5" value={amount}
          autoFocus={!expense} onChange={(e) => setAmount(e.target.value)} aria-label="金額（港元）" />
        {amountBad && <p className="error">請輸入大於 0 的金額，最多兩位小數。</p>}

        <label className="label">分類</label>
        <div className="chips">
          {CATEGORIES.map((c) => (
            <button type="button" key={c.id} className={`chip ${category === c.id ? 'on' : ''}`} onClick={() => setCategory(c.id)}>{c.label}</button>
          ))}
        </div>

        <label className="label">日期</label>
        <input className="field" type="date" value={date} required onChange={(e) => setDate(e.target.value)} />

        <label className="label">備註</label>
        <input className="field" placeholder="可留空" value={note} maxLength={100} onChange={(e) => setNote(e.target.value)} />

        {confirming ? (
          <div className="confirm">
            <p>刪除這筆支出？</p>
            <div className="sheet-actions">
              <button type="button" className="btn ghost" onClick={() => setConfirming(false)}>取消</button>
              <button type="button" className="btn danger" onClick={onDelete}>確認刪除</button>
            </div>
          </div>
        ) : (
          <div className="sheet-actions">
            {onDelete && <button type="button" className="btn danger" onClick={() => setConfirming(true)}>刪除</button>}
            <button type="button" className="btn ghost" onClick={onClose}>取消</button>
            <button className="btn primary" disabled={!canSave}>{expense ? '儲存' : '加入'}</button>
          </div>
        )}
      </form>
    </div>
  )
}
