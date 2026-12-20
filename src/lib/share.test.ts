import { test } from 'node:test'
import assert from 'node:assert/strict'
import { APP_SHARE_TITLE, appShareUrl, canNativeShare, copyAppLink, shareAppLink } from './share.ts'

test('appShareUrl：只保留純淨 origin，去除查詢參數與路徑', () => {
  assert.equal(appShareUrl('https://honey-do.vercel.app'), 'https://honey-do.vercel.app')
  assert.equal(appShareUrl('https://honey-do.vercel.app/?page=calendar&gcal=abc'), 'https://honey-do.vercel.app')
  assert.equal(appShareUrl('https://honey-do.vercel.app/sub?x=1#top'), 'https://honey-do.vercel.app')
  assert.equal(appShareUrl(''), '')
})

test('canNativeShare：偵測 navigator.share', () => {
  assert.equal(canNativeShare({ share: async () => {} }), true)
  assert.equal(canNativeShare({}), false)
  assert.equal(canNativeShare(undefined), false)
})

test('shareAppLink：成功使用原生分享', async () => {
  let payload: { title?: string; url?: string } | null = null
  const res = await shareAppLink('https://honey-do.vercel.app', {
    share: async (data) => { payload = data },
  })
  assert.equal(res, 'shared')
  assert.deepEqual(payload, { title: APP_SHARE_TITLE, url: 'https://honey-do.vercel.app' })
})

test('shareAppLink：用戶取消（AbortError）靜默處理且唔觸發複製', async () => {
  let copied = false
  const abort = Object.assign(new Error('cancelled'), { name: 'AbortError' })
  const res = await shareAppLink('https://honey-do.vercel.app', {
    share: async () => { throw abort },
    clipboard: { writeText: async () => { copied = true } },
  })
  assert.equal(res, 'cancelled')
  assert.equal(copied, false)
})

test('shareAppLink：原生分享失敗或唔支援時退回複製連結', async () => {
  let text = ''
  const nav = {
    share: async () => { throw new Error('NotAllowedError') },
    clipboard: { writeText: async (v: string) => { text = v } },
  }
  assert.equal(await shareAppLink('https://honey-do.vercel.app', nav), 'copied')
  assert.equal(text, 'https://honey-do.vercel.app')

  text = ''
  assert.equal(await shareAppLink('https://honey-do.vercel.app', { clipboard: nav.clipboard }), 'copied')
  assert.equal(text, 'https://honey-do.vercel.app')
})

test('copyAppLink：剪貼簿失敗或唔可用時回傳 false', async () => {
  assert.equal(await copyAppLink('https://honey-do.vercel.app', {}), false)
  assert.equal(
    await copyAppLink('https://honey-do.vercel.app', {
      clipboard: { writeText: async () => { throw new Error('denied') } },
    }),
    false,
  )
})
