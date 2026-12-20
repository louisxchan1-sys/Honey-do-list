import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './arcade.css'
import App from './App.tsx'

// A new version's service worker takes over right away (skipWaiting); reload once so
// the page runs the new code too, instead of the cached old one until the next launch.
if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
  let reloaded = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded) return
    reloaded = true
    location.reload()
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
