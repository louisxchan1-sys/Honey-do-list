import { useState } from 'react'
import type { User } from 'firebase/auth'
import { byCategory, categoryLabel, categoryOf, formatHKD, monthTotal, type Expense, type ExpenseInput } from '../lib/expenses'
import { addExpense, deleteExpense, updateExpense, useExpenses } from '../lib/expensesDb'
import { dateLabel, shiftMonth } from '../lib/calendar'
import { todayISO } from '../lib/dates'
import type { Household } from '../lib/types'
import { ExpenseSheet } from './ExpenseSheet'
import { ExpenseDonut } from './ExpenseDonut'
import { SwipeRow } from './SwipeRow'

type Editing = { kind: 'new' } | { kind: 'edit'; expense: Expense } | null

const fire = (p: Promise<unknown>) => p.catch((e) => console.error(e))

export function Expenses({ user, household }: { user: User; household: Household }) {
  const hid = household.id
  const [month, setMonth] = useState(() => todayISO().slice(0, 7))
  const items = useExpenses(hid, month)
  const [editing, setEditing] = useState<Editing>(null)
  const [swiped, setSwiped] = useState<string | null>(null)

  function save(input: ExpenseInput) {
    if (editing?.kind === 'edit') fire(updateExpense(hid, editing.expense.id, input))
    else fire(addExpense(hid, user.uid, input))
    setMonth(input.date.slice(0, 7)) // 記完跳去嗰筆所屬月份
    setEditing(null)
  }

  const sheetExpense = editing?.kind === 'edit' ? editing.expense : null

  return (
    <div className="app">
      <header className="topbar">
        <h1>記帳</h1>
        <button className="icon-btn add" onClick={() => setEditing({ kind: 'new' })} aria-label="新增支出">＋</button>
      </header>

      <section className="cal-month">
        <div className="cal-month-head">
          <button className="icon-btn" aria-label="上個月" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <b>{month.slice(0, 4)} 年 {Number(month.slice(5))} 月</b>
          <button className="icon-btn" aria-label="下個月" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>
        {items && (
          <div className="exp-summary">
            <ExpenseDonut cats={byCategory(items)} total={monthTotal(items)} />
            {byCategory(items).map((c) => (
              <div key={c.category} className="exp-cat">
                <span><i className="exp-dot" style={{ background: categoryOf(c.category).color }} />{c.label}</span>
                <span>{formatHKD(c.total)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <main className="list exp-list">
        {items === null ? (
          <p role="status" className="muted center loading">載入中…</p>
        ) : items.length === 0 ? (
          <p className="muted center">這個月未有支出</p>
        ) : (
          <ul>
            {items.map((e) => (
              <SwipeRow key={e.id} open={swiped === e.id} onOpenChange={(o) => setSwiped(o ? e.id : null)}
                onDelete={() => { fire(deleteExpense(hid, e.id)); setSwiped(null) }}>
                <div className="task">
                  <span className="exp-icon" style={{ background: categoryOf(e.category).color + '2e' }} aria-hidden="true">{categoryOf(e.category).icon}</span>
                  <button className="task-body tap" onClick={() => setEditing({ kind: 'edit', expense: e })}>
                    <span className="exp-row"><span className="task-title">{categoryLabel(e.category)}</span><b>{formatHKD(e.amount)}</b></span>
                    {e.note && <span className="task-note">{e.note}</span>}
                    <span className="due">{dateLabel(e.date)}</span>
                  </button>
                </div>
              </SwipeRow>
            ))}
          </ul>
        )}
      </main>

      {editing && (
        <ExpenseSheet
          expense={sheetExpense}
          onSave={save}
          onClose={() => setEditing(null)}
          onDelete={sheetExpense ? () => { fire(deleteExpense(hid, sheetExpense.id)); setEditing(null) } : undefined}
        />
      )}
    </div>
  )
}
