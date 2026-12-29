// 非強制式 Service Worker 更新管理：偵測到新版時顯示橫幅，讓用戶完成當前操作後主動更新。
import { useEffect, useState } from 'react'

type Listener = (ready: boolean) => void

let waitingWorker: ServiceWorker | null = null
let updateReady = false
let initialized = false
const listeners = new Set<Listener>()

function notify(ready: boolean) {
  updateReady = ready
  for (const fn of listeners) fn(ready)
}

function trackRegistration(reg: ServiceWorkerRegistration) {
  if (reg.waiting && navigator.serviceWorker.controller) {
    waitingWorker = reg.waiting
    notify(true)
  }
  reg.addEventListener('updatefound', () => {
    const installing = reg.installing
    if (!installing) return
    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed' && navigator.serviceWorker.controller) {
        waitingWorker = installing
        notify(true)
      }
    })
  })
}

export function initSwUpdate() {
  if (initialized || !('serviceWorker' in navigator)) return
  initialized = true

  let reloading = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!reloading && waitingWorker) {
      reloading = true
      location.reload()
    }
  })

  navigator.serviceWorker.getRegistration('/').then((reg) => {
    if (reg) trackRegistration(reg)
  }).catch(() => {})
}

export function applySwUpdate() {
  if (!waitingWorker) {
    location.reload()
    return
  }
  waitingWorker.postMessage({ type: 'SKIP_WAITING' })
}

export function dismissSwUpdate() {
  notify(false)
}

export function useSwUpdate() {
  const [ready, setReady] = useState(updateReady)
  useEffect(() => {
    listeners.add(setReady)
    return () => { listeners.delete(setReady) }
  }, [])
  return ready
}
