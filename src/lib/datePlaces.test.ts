import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_CHAT_TEXT,
  buildCalendarTaskInput,
  buildMapsNavUrl,
  buildMapsSearchFallbackUrl,
  buildShareChatText,
  detectSourceLabel,
  filterDatePlaces,
  inferRegionFromAddress,
  isMutualWant,
  isValidSourceUrl,
  newDatePlaceDoc,
  normalizeExternalUrl,
  normalizeReview,
  pickRandomPlace,
  regionDisplay,
  sanitizeDatePlaceInput,
  wantCount,
  type DatePlace,
} from './datePlaces.ts'

const ts = (ms: number) => ({ toMillis: () => ms })

function makePlace(over: Partial<DatePlace> = {}): DatePlace {
  return {
    id: 'p1',
    name: '海邊咖啡室',
    category: 'food',
    region: 'hk',
    customRegion: '堅尼地城',
    address: '香港堅尼地城新海旁 1 號',
    sourceUrl: 'https://www.instagram.com/p/demo/',
    placeId: null,
    lat: null,
    lng: null,
    note: '日落位要早半小時去',
    status: 'want',
    wants: { u1: true },
    visitedDate: null,
    reviews: {},
    createdBy: 'u1',
    createdAt: ts(1000),
    updatedAt: ts(1000),
    ...over,
  }
}

test('normalizeExternalUrl & isValidSourceUrl：接受 http/https 與常見網域，拒絕不安全協定', () => {
  assert.equal(normalizeExternalUrl('https://maps.app.goo.gl/abc123'), 'https://maps.app.goo.gl/abc123')
  assert.equal(normalizeExternalUrl('  maps.app.goo.gl/abc123  '), 'https://maps.app.goo.gl/abc123')
  assert.equal(normalizeExternalUrl('http://openrice.com/zh/hongkong'), 'http://openrice.com/zh/hongkong')
  assert.equal(normalizeExternalUrl('javascript:alert(1)'), null)
  assert.equal(normalizeExternalUrl('data:text/html,hi'), null)
  assert.equal(normalizeExternalUrl('not a url'), null)
  assert.equal(normalizeExternalUrl(''), null)
  assert.equal(isValidSourceUrl(''), true)
  assert.equal(isValidSourceUrl('https://www.xiaohongshu.com/explore/123'), true)
  assert.equal(isValidSourceUrl('javascript:void(0)'), false)
})

test('detectSourceLabel：自動辨識 Google Maps、IG、小紅書、OpenRice', () => {
  assert.equal(detectSourceLabel('https://maps.app.goo.gl/xyz'), 'Google Maps')
  assert.equal(detectSourceLabel('https://www.google.com/maps/place/Test'), 'Google Maps')
  assert.equal(detectSourceLabel('https://www.instagram.com/reel/abc'), 'Instagram')
  assert.equal(detectSourceLabel('https://www.xiaohongshu.com/explore/1'), '小紅書')
  assert.equal(detectSourceLabel('https://www.openrice.com/zh/hongkong/r-test'), 'OpenRice')
  assert.equal(detectSourceLabel('https://example.com/date'), '來源連結')
})

test('buildMapsNavUrl：有 placeId／座標用導航，否則優雅降級為搜尋連結', () => {
  const withPlaceId = new URL(
    buildMapsNavUrl(makePlace({ placeId: 'ChIJ123', lat: 22.2819, lng: 114.128 })),
  )
  assert.equal(withPlaceId.origin + withPlaceId.pathname, 'https://www.google.com/maps/dir/')
  assert.equal(withPlaceId.searchParams.get('destination'), '22.2819,114.128')
  assert.equal(withPlaceId.searchParams.get('destination_place_id'), 'ChIJ123')

  const coordsOnly = new URL(
    buildMapsNavUrl(makePlace({ placeId: null, lat: 22.3, lng: 114.17 })),
  )
  assert.equal(coordsOnly.origin + coordsOnly.pathname, 'https://www.google.com/maps/dir/')
  assert.equal(coordsOnly.searchParams.get('destination_place_id'), null)

  const fallback = new URL(buildMapsNavUrl(makePlace({ placeId: null, lat: null, lng: null })))
  assert.equal(fallback.origin + fallback.pathname, 'https://www.google.com/maps/search/')
  assert.ok(fallback.searchParams.get('query')?.includes('海邊咖啡室'))

  const quick = new URL(buildMapsSearchFallbackUrl('西九文化區'))
  assert.equal(quick.searchParams.get('query'), '西九文化區')
})

test('inferRegionFromAddress & regionDisplay：辨識香港分區、海外與自訂地區', () => {
  assert.deepEqual(inferRegionFromAddress('香港中環皇后大道中 80 號'), { region: 'hk', customRegion: '中環' })
  assert.deepEqual(inferRegionFromAddress('Tsim Sha Tsui, Kowloon, Hong Kong'), { region: 'kln', customRegion: '尖沙咀' })
  assert.deepEqual(inferRegionFromAddress('香港新界西貢海傍街 12 號'), { region: 'nt', customRegion: '西貢' })
  assert.deepEqual(inferRegionFromAddress('香港長洲東灣路'), { region: 'islands', customRegion: '長洲' })
  assert.deepEqual(inferRegionFromAddress('Shibuya, Tokyo, Japan'), { region: 'overseas', customRegion: '東京' })
  assert.deepEqual(inferRegionFromAddress('Unknown Street', 35.68, 139.76), { region: 'overseas', customRegion: '' })

  assert.equal(regionDisplay({ region: 'hk', customRegion: '堅尼地城' }), '港島 · 堅尼地城')
  assert.equal(regionDisplay({ region: 'hk', customRegion: '' }), '港島')
  assert.equal(regionDisplay({ region: 'custom', customRegion: '大館附近' }), '大館附近')
  assert.equal(regionDisplay({ region: 'custom', customRegion: '' }), '自訂')
})

test('雙人心心狀態與 filterDatePlaces 排序：雙方都想去排最前，已去過按日期降序', () => {
  const members = ['u1', 'u2']
  const pOne = makePlace({ id: 'one', wants: { u1: true }, createdAt: ts(3000) })
  const pMutual = makePlace({ id: 'mutual', wants: { u1: true, u2: true }, region: 'kln', createdAt: ts(1000) })
  const pZero = makePlace({ id: 'zero', wants: {}, createdAt: ts(5000) })
  const pVisitedOld = makePlace({ id: 'v1', status: 'visited', visitedDate: '2026-11-10', createdAt: ts(2000) })
  const pVisitedNew = makePlace({ id: 'v2', status: 'visited', visitedDate: '2026-12-20', createdAt: ts(1000) })

  assert.equal(wantCount(pMutual, members), 2)
  assert.equal(isMutualWant(pMutual, members), true)
  assert.equal(isMutualWant(pOne, members), false)
  assert.equal(isMutualWant(pMutual, ['u1']), false) // 單人家庭唔算「兩個人都想去」

  const all = [pOne, pMutual, pZero, pVisitedOld, pVisitedNew]
  const wantList = filterDatePlaces(all, { status: 'want', category: 'all', region: 'all', mutualOnly: false }, members)
  assert.deepEqual(wantList.map((p) => p.id), ['mutual', 'one', 'zero'])

  const mutualOnlyList = filterDatePlaces(all, { status: 'want', category: 'all', region: 'all', mutualOnly: true }, members)
  assert.deepEqual(mutualOnlyList.map((p) => p.id), ['mutual'])

  const klnList = filterDatePlaces(all, { status: 'want', category: 'all', region: 'kln', mutualOnly: false }, members)
  assert.deepEqual(klnList.map((p) => p.id), ['mutual'])

  const visitedList = filterDatePlaces(all, { status: 'visited', category: 'all', region: 'all', mutualOnly: false }, members)
  assert.deepEqual(visitedList.map((p) => p.id), ['v2', 'v1'])
})

test('pickRandomPlace「今日去邊度？」：只抽想去、支援篩選並於再抽時避開上一個', () => {
  const members = ['u1', 'u2']
  const list = [
    makePlace({ id: 'a', category: 'food', region: 'hk', wants: { u1: true, u2: true } }),
    makePlace({ id: 'b', category: 'food', region: 'hk', wants: { u1: true } }),
    makePlace({ id: 'c', category: 'night', region: 'kln', wants: { u1: true, u2: true } }),
    makePlace({ id: 'done', status: 'visited', category: 'food', region: 'hk', wants: { u1: true, u2: true } }),
  ]

  // 已去過絕不被抽出；rng=0 取第一個，傳入 excludeId='a' 必改抽 'b'
  const first = pickRandomPlace(list, { category: 'food', region: 'hk', mutualOnly: false }, members, () => 0)
  assert.equal(first.poolCount, 2)
  assert.equal(first.picked?.id, 'a')

  const reroll = pickRandomPlace(list, { category: 'food', region: 'hk', mutualOnly: false, excludeId: 'a' }, members, () => 0)
  assert.equal(reroll.poolCount, 2)
  assert.equal(reroll.picked?.id, 'b')

  // 篩「兩個人都想去」+「夜景散步」只剩 'c'
  const single = pickRandomPlace(list, { category: 'night', region: 'all', mutualOnly: true, excludeId: 'c' }, members, () => 0.9)
  assert.equal(single.poolCount, 1)
  assert.equal(single.picked?.id, 'c')

  // 無符合條件
  const empty = pickRandomPlace(list, { category: 'indoor', region: 'all', mutualOnly: false }, members)
  assert.equal(empty.poolCount, 0)
  assert.equal(empty.picked, null)
})

test('buildCalendarTaskInput：預填兩個人共享日程、時間、地址與連結', () => {
  const place = makePlace({
    name: '西九海濱野餐',
    address: '西九文化區藝術公園',
    sourceUrl: 'https://maps.app.goo.gl/westk',
    note: '帶野餐墊同小食',
  })
  const task = buildCalendarTaskInput(place, { date: '2026-12-26', time: '17:30' })
  assert.equal(task.title, '17:30 約會：西九海濱野餐')
  assert.equal(task.assignee, 'both')
  assert.equal(task.dueDate, '2026-12-26')
  assert.equal(task.urgent, false)
  assert.equal(task.repeat, null)
  assert.ok(task.note.includes('西九文化區藝術公園'))
  assert.ok(task.note.includes('https://maps.app.goo.gl/westk'))
  assert.ok(task.note.includes('帶野餐墊同小食'))
})

test('buildShareChatText：產生清晰聊天室訊息且不超 1000 字', () => {
  const place = makePlace({
    name: '大館夜景酒吧',
    category: 'night',
    region: 'hk',
    customRegion: '中環',
    sourceUrl: 'https://www.instagram.com/p/taikwun/',
  })
  const normal = buildShareChatText(place)
  assert.ok(normal.startsWith('不如去呢度？📍 大館夜景酒吧'))
  assert.ok(normal.includes('🌙 夜景散步 · 港島 · 中環'))
  assert.ok(normal.includes('https://www.instagram.com/p/taikwun/'))
  assert.ok(normal.includes('https://www.google.com/maps/'))
  assert.ok(normal.length <= MAX_CHAT_TEXT)

  const fromDraw = buildShareChatText(place, { fromDraw: true })
  assert.ok(fromDraw.startsWith('🎲 今日抽中呢度！📍 大館夜景酒吧'))
})

test('sanitizeDatePlaceInput、newDatePlaceDoc 與 normalizeReview 守住邊界值', () => {
  const clean = sanitizeDatePlaceInput({
    name: '  測試咖啡店  ',
    category: 'food',
    region: 'kln',
    customRegion: '  尖沙咀 ',
    address: ' 九龍尖沙咀海防道 ',
    sourceUrl: 'javascript:alert(1)',
    placeId: '  pid1  ',
    lat: 22.298,
    lng: 114.172,
    note: '  必試提拉米蘇 ',
  })
  assert.equal(clean.name, '測試咖啡店')
  assert.equal(clean.sourceUrl, '')
  assert.equal(clean.placeId, 'pid1')

  const doc = newDatePlaceDoc('u1', clean, 'NOW')
  assert.equal(doc.status, 'want')
  assert.deepEqual(doc.wants, { u1: true })
  assert.equal(doc.createdBy, 'u1')
  assert.equal(doc.createdAt, 'NOW')
  assert.equal(doc.updatedAt, 'NOW')

  const badReview = normalizeReview({ rating: 9, revisit: 'maybe', comment: '  好舒服  ' })
  assert.equal(badReview.rating, null)
  assert.equal(badReview.revisit, 'maybe')
  assert.equal(badReview.comment, '好舒服')
})
