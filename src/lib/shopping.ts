export const SHOP_CATEGORIES = [
  { id: 'produce', label: '蔬果' },
  { id: 'meat', label: '肉類海鮮' },
  { id: 'dairy', label: '奶類蛋' },
  { id: 'pantry', label: '乾貨零食' },
  { id: 'household', label: '日用品' },
  { id: 'other', label: '其他' },
] as const

export type ShopCategory = (typeof SHOP_CATEGORIES)[number]['id']

export interface ShopItem {
  id: string
  name: string
  /** 數量，自由文字（例如「2 盒」），可留空。 */
  qty: string
  category: ShopCategory
  done: boolean
  boughtBy: string | null
  boughtAt: { toMillis(): number } | null
  /** 「清除已買」之後：唔再喺清單，改喺「最近買過」出現。 */
  cleared: boolean
  createdBy: string
  createdAt: { toMillis(): number } | null
}

export type ShopInput = Pick<ShopItem, 'name' | 'qty' | 'category'>

/** 「最近買過」最多保留幾多項；再舊嘅喺清除時刪走。 */
export const RECENT_MAX = 30

const ms = (t: { toMillis(): number } | null) => t?.toMillis() ?? Infinity
const key = (name: string) => name.trim().toLowerCase()

/** 未買嘅按分類分組（舊到新）；已買嘅沉底（最新剔嘅先）；「最近買過」最新先。 */
export function splitShopping(items: ShopItem[]) {
  const todo = items.filter((i) => !i.done)
  const groups = SHOP_CATEGORIES.map((c) => ({
    ...c,
    items: todo.filter((i) => i.category === c.id).sort((a, b) => ms(a.createdAt) - ms(b.createdAt)),
  })).filter((g) => g.items.length)
  const bought = items.filter((i) => i.done && !i.cleared).sort((a, b) => ms(b.boughtAt) - ms(a.boughtAt))
  const recent = items.filter((i) => i.cleared).sort((a, b) => ms(b.boughtAt) - ms(a.boughtAt))
  return { groups, todoCount: todo.length, bought, recent }
}

/**
 * 「清除已買」：已買嘅轉做 cleared；同名嘅舊 cleared 刪走（最近買過唔會重複），
 * 超過 RECENT_MAX 嘅最舊幾項都刪走。
 */
export function clearPlan(items: ShopItem[]) {
  const bought = items.filter((i) => i.done && !i.cleared)
  const names = new Set(bought.map((i) => key(i.name)))
  const old = items.filter((i) => i.cleared)
  const dupes = old.filter((i) => names.has(key(i.name)))
  const kept = old.filter((i) => !names.has(key(i.name))).sort((a, b) => ms(b.boughtAt) - ms(a.boughtAt))
  const overflow = kept.slice(Math.max(0, RECENT_MAX - bought.length))
  return { clear: bought.map((i) => i.id), remove: [...dupes, ...overflow].map((i) => i.id) }
}

/** 收集 item，靜咗 `wait` 毫秒先一次過 flush（每加一項就重新計時）；附 flushNow 供離頁即時送出。 */
export function debounceBatch<T>(wait: number, flush: (items: T[]) => void) {
  let pending: T[] = []
  let timer: ReturnType<typeof setTimeout> | undefined
  const runFlush = () => {
    clearTimeout(timer)
    timer = undefined
    if (!pending.length) return
    const batch = pending
    pending = []
    flush(batch)
  }
  const add = ((item: T) => {
    pending.push(item)
    clearTimeout(timer)
    timer = setTimeout(runFlush, wait)
  }) as ((item: T) => void) & { flushNow: () => void }
  add.flushNow = runFlush
  return add
}
