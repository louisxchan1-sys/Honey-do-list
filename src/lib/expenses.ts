export const CATEGORIES = [
  { id: 'food', label: '飲食', color: '#e2725b', icon: '🍜' },
  { id: 'transport', label: '交通', color: '#5b8bc9', icon: '🚌' },
  { id: 'daily', label: '日用品', color: '#5f9471', icon: '🧴' },
  { id: 'home', label: '家居', color: '#d4a03a', icon: '🏠' },
  { id: 'fun', label: '娛樂', color: '#8a6bb8', icon: '🎬' },
  { id: 'other', label: '其他', color: '#8a8178', icon: '📦' },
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

/** 「12.5」「$1,250」「.5」→ 仙；最多兩位小數，不合法或超出範圍回 null。 */
export function parseAmount(raw: string): number | null {
  const s = raw.trim().replace(/^HK\$/i, '').replace(/^\$/, '').trim()
  if (!s) return null
  // 允許千分位逗號（如 1,250 或 12,345.50），但拒絕連續逗號或不規則逗號位置。
  if (s.includes(',') && !/^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/.test(s)) return null
  const plain = s.replace(/,/g, '')
  const normalized = plain.startsWith('.') ? `0${plain}` : plain
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(normalized)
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

/** 統一兩位小數格式（如 $42.00、$188.50），便於記帳清單縱向對齊。 */
export function formatHKDFixed(cents: number): string {
  return '$' + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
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

export const categoryOf = (id: Category) => CATEGORIES.find((c) => c.id === id)!

/** 甜甜圈每段：佔比（整數 %，總和 100）、弧長同起點，按 byCategory 次序。 */
export function donutSegments(cats: { category: Category; total: number }[], circumference: number) {
  const sum = monthTotal(cats.map((c) => ({ amount: c.total })))
  if (sum === 0) return []
  const exact = cats.map((c) => (c.total / sum) * 100)
  const pcts = exact.map(Math.floor)
  // 最大餘數法，令百分比加埋啱啱 100
  const order = exact.map((x, i) => [x - pcts[i], i] as const).sort((a, b) => b[0] - a[0])
  const missing = 100 - pcts.reduce((a, b) => a + b, 0)
  for (let k = 0; k < missing; k++) pcts[order[k][1]]++
  let offset = 0
  return cats.map((c, i) => {
    const length = (c.total / sum) * circumference
    const seg = { category: c.category, pct: pcts[i], length, offset }
    offset += length
    return seg
  })
}
