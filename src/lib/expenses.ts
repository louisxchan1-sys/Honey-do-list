export const CATEGORIES = [
  { id: 'food', label: '飲食' },
  { id: 'transport', label: '交通' },
  { id: 'daily', label: '日用品' },
  { id: 'home', label: '家居' },
  { id: 'fun', label: '娛樂' },
  { id: 'other', label: '其他' },
] as const

export type Category = (typeof CATEGORIES)[number]['id']

export const categoryLabel = (c: Category) => CATEGORIES.find((x) => x.id === c)?.label ?? c

export interface Expense {
  id: string
  /** 金額（仙），正整數。 */
  amount: number
  category: Category
  note: string
  /** 本地日期 YYYY-MM-DD。 */
  date: string
  createdBy: string
  createdAt: { toMillis(): number } | null
}

export type ExpenseInput = Pick<Expense, 'amount' | 'category' | 'note' | 'date'>

/** 上限 $999,999.99；同 firestore.rules 一致。 */
export const MAX_CENTS = 99_999_999

/** 「12.5」→ 1250 仙；最多兩位小數，唔合法或超出範圍回 null。 */
export function parseAmount(raw: string): number | null {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(raw.trim())
  if (!m) return null
  const cents = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'))
  return cents > 0 && cents <= MAX_CENTS ? cents : null
}

/** 1250 → 「12.5」，俾修改時填返入輸入格。 */
export const amountInput = (cents: number) => String(cents / 100)

/** 1234550 → 「$12,345.50」；整數唔顯示小數。 */
export function formatHKD(cents: number): string {
  const digits = cents % 100 === 0 ? 0 : 2
  return '$' + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export const monthTotal = (list: Pick<Expense, 'amount'>[]) => list.reduce((s, e) => s + e.amount, 0)

/** 有支出嘅分類同小計，金額大到細。 */
export function byCategory(list: Pick<Expense, 'amount' | 'category'>[]): { category: Category; label: string; total: number }[] {
  return CATEGORIES
    .map((c) => ({ category: c.id as Category, label: c.label as string, total: monthTotal(list.filter((e) => e.category === c.id)) }))
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total)
}

/** 'YYYY-MM' 嘅日期範圍 [由, 至)。 */
export function monthRange(ym: string): [string, string] {
  const [y, m] = ym.split('-').map(Number)
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
  return [`${ym}-01`, `${next}-01`]
}
