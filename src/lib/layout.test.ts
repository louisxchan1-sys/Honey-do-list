import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
const appTsx = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8')
const tabBarTsx = readFileSync(new URL('../components/TabBar.tsx', import.meta.url), 'utf8')

function ruleBody(source: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = source.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`))
  assert.ok(match, `missing CSS rule for ${selector}`)
  return match[1]
}

test('viewport and App Shell lock outer scroll to prevent iOS dock rubber-band shift', () => {
  const htmlRule = ruleBody(css, 'html')
  assert.match(htmlRule, /overflow:\s*hidden/)
  assert.match(htmlRule, /overscroll-behavior:\s*none/)

  const bodyRule = ruleBody(css, 'body')
  assert.match(bodyRule, /position:\s*fixed/)
  assert.match(bodyRule, /inset:\s*0/)
  assert.match(bodyRule, /overflow:\s*hidden/)
  assert.match(bodyRule, /overscroll-behavior:\s*none/)

  const shellRule = ruleBody(css, '.app-shell')
  assert.match(shellRule, /position:\s*fixed/)
  assert.match(shellRule, /flex-direction:\s*column/)
  assert.match(shellRule, /overflow:\s*hidden/)
  assert.match(shellRule, /overscroll-behavior:\s*none/)
  assert.doesNotMatch(shellRule, /\b(transform|filter|backdrop-filter|contain)\s*:/)

  const scrollRule = ruleBody(css, '.app-scroll')
  assert.match(scrollRule, /overflow-y:\s*auto/)
  assert.match(scrollRule, /overflow-x:\s*hidden/)
  assert.match(scrollRule, /overscroll-behavior-y:\s*contain/)
  assert.match(scrollRule, /overscroll-behavior-x:\s*none/)
  assert.doesNotMatch(scrollRule, /\b(transform|filter|backdrop-filter|contain)\s*:/)
})

test('bottom dock is a non-scrolling flex sibling with safe-area padding and touch-action lock', () => {
  const tabbarRule = ruleBody(css, '.tabbar')
  assert.match(tabbarRule, /flex:\s*none/)
  assert.doesNotMatch(tabbarRule, /position:\s*fixed/)
  assert.match(tabbarRule, /var\(--safe-bottom\)/)
  assert.match(tabbarRule, /touch-action:\s*none/)
})

test('App mounts pages inside .app-shell and preserves all 5 dock tabs', () => {
  assert.match(appTsx, /className="app-shell"/)
  assert.match(appTsx, /page === 'chat' \? 'app-pane-chat' : 'app-scroll'/)
  assert.match(appTsx, /<TabBar page=\{tab\} onChange=\{setPage\} unread=\{unread\} \/>/)

  for (const label of ['首頁', '日曆', '聊天', '記帳', '我們']) {
    assert.ok(tabBarTsx.includes(`<span>${label}</span>`), `missing dock tab ${label}`)
  }
})
