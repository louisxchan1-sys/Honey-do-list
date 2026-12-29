/**
 * 共用 Firestore 監聽自動重試器。
 * 剛建立或加入家、權杖刷新或網路閃斷時 onSnapshot 可能報錯終止，
 * 以指數退避（500ms → 10s）重新訂閱，避免頁面永久停在「載入中…」。
 */
export function listenWithRetry(start: (onError: (e: Error) => void) => () => void) {
  let unsub: (() => void) | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let delay = 500
  let stopped = false

  const run = () => {
    if (stopped) return
    unsub = start((e) => {
      console.warn('listener error, retrying', e.message)
      unsub?.()
      unsub = null
      if (stopped) return
      timer = setTimeout(run, delay)
      delay = Math.min(delay * 2, 10_000)
    })
  }

  run()
  return () => {
    stopped = true
    clearTimeout(timer)
    unsub?.()
  }
}
