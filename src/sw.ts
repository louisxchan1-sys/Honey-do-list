/// <reference lib="webworker" />
// One service worker for both offline caching and push notifications.
// (iOS only delivers Web Push to the service worker of the home-screen app.)
import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare const self: ServiceWorkerGlobalScope

clientsClaim()
cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

// 由前端更新橫幅主動觸發切換，避免中斷正在填寫的表單或小遊戲對局。
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    void self.skipWaiting()
  }
})
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    denylist: [/^\/__\//, /^\/api\//], // Firebase auth handler and Vercel API stay on the network
  }),
)

interface PushPayload {
  notification?: { title?: string; body?: string }
  data?: Record<string, string>
}

self.addEventListener('push', (event) => {
  let p: PushPayload = {}
  try {
    p = event.data?.json() ?? {}
  } catch {
    p = { data: { body: event.data?.text() ?? '' } }
  }
  const title = p.data?.title || p.notification?.title || 'Honey-do'
  const body = p.data?.body || p.notification?.body || ''
  // iOS revokes permission if a push does not show a notification, so always show one.
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/pwa-192.png',
      badge: '/pwa-192.png',
      tag: p.data?.tag,
      // A newer chat message replaces the older one but should still buzz.
      renotify: !!p.data?.tag?.startsWith('chat-'),
      data: { url: p.data?.url || '/' },
    } as NotificationOptions & { renotify?: boolean }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data?.url as string) || '/'
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = wins.find((w) => new URL(w.url).origin === self.location.origin)
      if (open) {
        const page = new URL(url, self.location.origin).searchParams.get('page') ?? 'tasks'
        open.postMessage({ type: 'open-page', page })
        return open.focus()
      }
      return self.clients.openWindow(url)
    })(),
  )
})
