import { useState } from 'react'
import type { User } from 'firebase/auth'
import { byCategory, categoryLabel, categoryOf, formatHKDFixed, monthTotal, type Category, type Expense, type ExpenseInput } from '../lib/expenses'
import { addExpense, deleteExpense, updateExpense, useExpenses } from '../lib/expensesDb'
import { dateLabel, shiftMonth } from '../lib/calendar'
import { todayISO } from '../lib/dates'
import { haptic } from '../lib/haptics'
import { fire, showToast } from '../lib/toast'
import type { Household } from '../lib/types'
import { ExpenseSheet } from './ExpenseSheet'
import { ExpenseDonut } from './ExpenseDonut'
import { SwipeRow } from './SwipeRow'

type Editing = { kind: 'new' } | { kind: 'edit'; expense: Expense } | null

export function Expenses({ user, household }: { user: User; household: Household }) {
  const hid = household.id
  const currentMonth = todayISO().slice(0, 7)
  const [month, setMonth] = useState(currentMonth)
  const [catFilter, setCatFilter] = useState<Category | null>(null)
  const items = useExpenses(hid, month)
  const [editing, setEditing] = useState<Editing>(null)
  const [swiped, setSwiped] = useState<string | null>(null)

  function save(input: ExpenseInput) {
    if (editing?.kind === 'edit') fire(updateExpense(hid, editing.expense.id, input), '未能更新支出。')
    else fire(addExpense(hid, user.uid, input), '未能新增支出。')
    setMonth(input.date.slice(0, 7))
    setEditing(null)
  }

  function removeWithUndo(e: Expense) {
    setSwiped(null)
    fire(deleteExpense(hid, e.id), '未能刪除支出。')
    showToast(`已刪除 ${categoryLabel(e.category)} ${formatHKDFixed(e.amount)}`, {
      tone: 'info',
      actionLabel: '復原',
      onAction: () => {
        fire(addExpense(hid, user.uid, { amount: e.amount, category: e.category, note: e.note, date: e.date }), '未能復原支出。')
      },
    })
  }

  const sheetExpense = editing?.kind === 'edit' ? editing.expense : null
  const cats = items ? byCategory(items) : []
  const visible = items && catFilter ? items.filter((e) => e.category === catFilter) : items

  return (
    <div className="app">
      <header className="topbar">
        <h1>記帳</h1>
        <button className="icon-btn add tap" onClick={() => setEditing({ kind: 'new' })} aria-label="新增支出">＋</button>
      </header>

      <section className="cal-month">
        <div className="cal-month-head">
          <button className="icon-btn" aria-label="上個月" onClick={() => { setMonth(shiftMonth(month, -1)); setCatFilter(null) }}>‹</button>
          <b>{month.slice(0, 4)} 年 {Number(month.slice(5))} 月</b>
          <button className="icon-btn" aria-label="下個月" onClick={() => { setMonth(shiftMonth(month, 1)); setCatFilter(null) }}>›</button>
        </div>
        {month !== currentMonth && (
          <button type="button" className="link cal-back" onClick={() => { setMonth(currentMonth); setCatFilter(null) }}>返回本月</button>
        )}
        {items && (
          <div className="exp-summary">
            <ExpenseDonut cats={cats} total={monthTotal(items)} />
            {cats.map((c) => {
              const active = catFilter === c.category
              return (
                <button
                  type="button"
                  key={c.category}
                  className={`exp-cat tap${active ? ' on' : ''}`}
                  aria-pressed={active}
                  onClick={() => { haptic('tap'); setCatFilter(active ? null : c.category) }}
                >
                  <span><i className="exp-dot" style={{ background: categoryOf(c.category).color }} />{c.label}</span>
                  <span className="exp-amt">{formatHKDFixed(c.total)}</span>
                </button>
              )
            })}
            {catFilter && (
              <button type="button" className="link exp-clear-filter" onClick={() => setCatFilter(null)}>顯示全部分類</button>
            )}
          </div>
        )}
      </section>

      <main className="list exp-list">
        {visible === null ? (
          <p role="status" className="muted center loading">載入中…</p>
        ) : visible.length === 0 ? (
          <p className="muted center">{catFilter ? '此分類暫無支出' : '這個月未有支出'}</p>
        ) : (
          <ul>
            {visible.map((e) => {
              const who = household.memberNames[e.createdBy]
              return (
                <SwipeRow key={e.id} open={swiped === e.id} onOpenChange={(o) => setSwiped(o ? e.id : null)}
                  onDelete={() => removeWithUndo(e)}>
                  <div className="task">
                    <span className="exp-icon" style={{ background: categoryOf(e.category).color + '2e' }} aria-hidden="true">{categoryOf(e.category).icon}</span>
                    <button className="task-body tap" onClick={() => setEditing({ kind: 'edit', expense: e })}>
                      <span className="exp-row"><span className="task-title">{categoryLabel(e.category)}</span><b className="exp-amt">{formatHKDFixed(e.amount)}</b></span>
                      {e.note && <span className="task-note">{e.note}</span>}
                      <span className="due">{dateLabel(e.date)}{who ? ` · ${who}記帳` : ''}</span>
                    </button>
                  </div>
                </SwipeRow>
              )
            })}
          </ul>
        )}
      </main>

      {editing && (
        <ExpenseSheet
          expense={sheetExpense}
          onSave={save}
          onClose={() => setEditing(null)}
          onDelete={sheetExpense ? () => { fire(deleteExpense(hid, sheetExpense.id), '未能刪除支出。'); setEditing(null) } : undefined}
        />
      )}
    </div>
  )
}
