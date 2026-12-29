import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Shown in Settings, so we can tell which version a phone is running.
const BUILD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Hong_Kong', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date())

export default defineConfig({
  define: { __BUILD__: JSON.stringify(BUILD) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      // Custom service worker (src/sw.ts): offline cache + Web Push.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pet/*.webp'],
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,ico}'],
      },
      manifest: {
        name: 'Honey-do 家務清單',
        short_name: 'Honey-do',
        description: '兩個人的家務清單，即時同步。',
        lang: 'zh-Hant-HK',
        theme_color: '#FBF6EF',
        background_color: '#FBF6EF',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [{ name: '購物清單', short_name: '購物', url: '/?page=shopping', icons: [{ src: 'pwa-192.png', sizes: '192x192' }] }],
      },
    }),
  ],
})
