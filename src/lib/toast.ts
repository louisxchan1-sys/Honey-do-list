// 全站輕量浮動提示（錯誤、成功、撤銷動作），避免寫入失敗被靜默吞掉。
import { useEffect, useState } from 'react'

export type ToastTone = 'info' | 'success' | 'error'

export interface ToastItem {
  id: number
  text: string
  tone: ToastTone
  actionLabel?: string
  onAction?: () => void
}

type Listener = (items: ToastItem[]) => void

let nextId = 1
let queue: ToastItem[] = []
const listeners = new Set<Listener>()
const timers = new Map<number, ReturnType<typeof setTimeout>>()

function emit() {
  for (const fn of listeners) fn(queue)
}

export function dismissToast(id: number) {
  const t = timers.get(id)
  if (t) {
    clearTimeout(t)
    timers.delete(id)
  }
  const next = queue.filter((x) => x.id !== id)
  if (next.length !== queue.length) {
    queue = next
    emit()
  }
}

export function showToast(
  text: string,
  opts?: { tone?: ToastTone; durationMs?: number; actionLabel?: string; onAction?: () => void },
) {
  const id = nextId++
  const item: ToastItem = {
    id,
    text,
    tone: opts?.tone ?? 'info',
    actionLabel: opts?.actionLabel,
    onAction: opts?.onAction,
  }
  queue = [...queue.slice(-2), item]
  emit()
  const ms = opts?.durationMs ?? (item.tone === 'error' ? 4500 : 3200)
  if (ms > 0) {
    timers.set(id, setTimeout(() => dismissToast(id), ms))
  }
  return id
}

export function useToasts() {
  const [items, setItems] = useState<ToastItem[]>(queue)
  useEffect(() => {
    listeners.add(setItems)
    return () => { listeners.delete(setItems) }
  }, [])
  return items
}

/** 執行非同步寫入；失敗時記錄控制台並彈出友善錯誤提示，絕不靜默吞錯。 */
export function fire(promise: Promise<unknown>, errorText = '操作失敗，請稍後再試。') {
  return promise.catch((e) => {
    console.error(e)
    const msg = (e as { code?: string })?.code === 'permission-denied'
      ? '沒有權限執行此操作，請重新整理或檢查登入狀態。'
      : errorText
    showToast(msg, { tone: 'error' })
  })
}
