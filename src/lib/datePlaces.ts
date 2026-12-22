// 「想去的約會地方」純資料處理、篩選、抽籤與聯動邏輯（無 Firebase／React 依賴，可直接以 node --test 測試）。
import type { TaskInput } from './types.ts'

export const DATE_CATEGORIES = [
  { id: 'food', label: '餐廳／咖啡店', emoji: '🍽️' },
  { id: 'spot', label: '打卡景點', emoji: '📸' },
  { id: 'activity', label: '活動體驗', emoji: '🎨' },
  { id: 'night', label: '夜景散步', emoji: '🌙' },
  { id: 'indoor', label: '室內避雨', emoji: '☔' },
  { id: 'other', label: '其他', emoji: '✨' },
] as const

export type DateCategory = (typeof DATE_CATEGORIES)[number]['id']

export const DATE_REGIONS = [
  { id: 'hk', label: '港島' },
  { id: 'kln', label: '九龍' },
  { id: 'nt', label: '新界' },
  { id: 'islands', label: '離島' },
  { id: 'overseas', label: '海外' },
  { id: 'custom', label: '自訂' },
] as const

export type DateRegion = (typeof DATE_REGIONS)[number]['id']
export type DateStatus = 'want' | 'visited'
export type RevisitChoice = 'yes' | 'maybe' | 'no'

export const REVISIT_OPTIONS: readonly { id: RevisitChoice; label: string }[] = [
  { id: 'yes', label: '會再訪' },
  { id: 'maybe', label: '睇心情' },
  { id: 'no', label: '一次就夠' },
] as const

export interface DateReview {
  /** 1–5 推薦度，null 表示未評星。 */
  rating: number | null
  /** 會否再訪 */
  revisit: RevisitChoice | null
  /** 簡短評語 */
  comment: string
  /** 毫秒時間戳 */
  updatedAt?: number
}

export interface DatePlace {
  id: string
  name: string
  category: DateCategory
  region: DateRegion
  /** 當 region === 'custom' 或補充細區（如：堅尼地城、東京）時填寫 */
  customRegion: string
  /** 地址（Google Maps 自動帶入或手填） */
  address: string
  /** 地圖／來源連結（Google Maps、IG、小紅書、OpenRice 等） */
  sourceUrl: string
  /** Google Places ID（如有） */
  placeId: string | null
  lat: number | null
  lng: number | null
  /** 備註（想吃的菜、預約提示、預算、營業時間等） */
  note: string
  status: DateStatus
  /** 雙人各自「想去」心心：{ [uid]: true } */
  wants: Record<string, boolean>
  /** 去過日期（YYYY-MM-DD） */
  visitedDate: string | null
  /** 雙方／個人打卡簡評：{ [uid]: DateReview } */
  reviews: Record<string, DateReview>
  createdBy: string
  createdAt: { toMillis(): number } | null
  updatedAt: { toMillis(): number } | null
}

export interface DatePlaceInput {
  name: string
  category: DateCategory
  region: DateRegion
  customRegion: string
  address: string
  sourceUrl: string
  placeId: string | null
  lat: number | null
  lng: number | null
  note: string
}

export interface DateFilter {
  status: DateStatus
  category: DateCategory | 'all'
  region: DateRegion | 'all'
  mutualOnly: boolean
}

export const MAX_NAME = 80
export const MAX_CUSTOM_REGION = 30
export const MAX_ADDRESS = 200
export const MAX_SOURCE_URL = 500
export const MAX_NOTE = 500
export const MAX_COMMENT = 200
export const MAX_CHAT_TEXT = 1000

const CATEGORY_MAP = Object.fromEntries(DATE_CATEGORIES.map((c) => [c.id, c])) as Record<DateCategory, (typeof DATE_CATEGORIES)[number]>
const REGION_MAP = Object.fromEntries(DATE_REGIONS.map((r) => [r.id, r])) as Record<DateRegion, (typeof DATE_REGIONS)[number]>
const REVISIT_MAP = Object.fromEntries(REVISIT_OPTIONS.map((r) => [r.id, r.label])) as Record<RevisitChoice, string>

export const categoryInfo = (id: DateCategory) => CATEGORY_MAP[id] ?? CATEGORY_MAP.other
export const regionLabel = (id: DateRegion) => REGION_MAP[id]?.label ?? '其他'
export const revisitLabel = (id: RevisitChoice | null | undefined) => (id ? REVISIT_MAP[id] ?? '' : '')

/** 顯示用地區文字：如「港島 · 堅尼地城」或「東京」。 */
export function regionDisplay(place: Pick<DatePlace, 'region' | 'customRegion'>): string {
  const custom = place.customRegion.trim()
  if (place.region === 'custom') return custom || '自訂'
  const base = regionLabel(place.region)
  if (!custom || custom === base) return base
  return `${base} · ${custom}`
}

/**
 * 清理並驗證外部網址。
 * 接受 http:// 或 https://；若用戶貼上省略協定的常見網域（如 maps.app.goo.gl/...），會自動補上 https://。
 * 拒絕 javascript:、data:、空白或無效網址。
 */
export function normalizeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  if (/[\s\r\n]/.test(trimmed)) return null

  let candidate = trimmed
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
  if (!hasScheme) {
    if (!/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+([/?#].*)?$/.test(trimmed)) return null
    candidate = `https://${trimmed}`
  }

  try {
    const u = new URL(candidate)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    if (!u.hostname || !u.hostname.includes('.')) return null
    const out = u.toString()
    return out.length <= MAX_SOURCE_URL ? out : null
  } catch {
    return null
  }
}

/** 來源連結可留空；若填寫必須是合法的 http/https 網址。 */
export function isValidSourceUrl(raw: string): boolean {
  if (!raw.trim()) return true
  return normalizeExternalUrl(raw) !== null
}

/** 根據網址自動辨識來源標籤。 */
export function detectSourceLabel(rawUrl: string): string {
  const norm = normalizeExternalUrl(rawUrl)
  if (!norm) return '來源連結'
  const host = new URL(norm).hostname.toLowerCase()
  const path = new URL(norm).pathname.toLowerCase()
  if (host === 'maps.app.goo.gl' || host.startsWith('maps.google.') || (host.endsWith('google.com') && path.startsWith('/maps')) || (host === 'goo.gl' && path.startsWith('/maps'))) {
    return 'Google Maps'
  }
  if (host.includes('instagram.com') || host === 'instagr.am') return 'Instagram'
  if (host.includes('xiaohongshu.com') || host === 'xhslink.com') return '小紅書'
  if (host.includes('openrice.com')) return 'OpenRice'
  if (host.includes('threads.net') || host.includes('threads.com')) return 'Threads'
  if (host.includes('youtube.com') || host === 'youtu.be') return 'YouTube'
  return '來源連結'
}

/** 建立一鍵 Google Maps 導航／搜尋連結（無 API key 亦照常運作）。 */
export function buildMapsNavUrl(
  place: Pick<DatePlace, 'name' | 'address' | 'region' | 'customRegion' | 'placeId' | 'lat' | 'lng'>,
): string {
  const hasCoords = typeof place.lat === 'number' && Number.isFinite(place.lat) && typeof place.lng === 'number' && Number.isFinite(place.lng)
  if (hasCoords) {
    const p = new URLSearchParams({ api: '1', destination: `${place.lat},${place.lng}` })
    if (place.placeId) p.set('destination_place_id', place.placeId)
    return `https://www.google.com/maps/dir/?${p}`
  }

  const name = place.name.trim()
  const address = place.address.trim()
  const parts: string[] = []
  if (name) parts.push(name)
  if (address && !address.toLowerCase().includes(name.toLowerCase())) {
    parts.push(address)
  } else if (!address) {
    const sub = place.customRegion.trim()
    if (sub) parts.push(sub)
    if (place.region === 'hk' || place.region === 'kln' || place.region === 'nt' || place.region === 'islands') {
      parts.push('香港')
    }
  }
  const query = parts.join(' ').trim() || '香港'
  return `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query })}`
}

/** 降級模式用：按關鍵字開啟 Google Maps 搜尋頁。 */
export function buildMapsSearchFallbackUrl(query: string): string {
  const q = query.trim() || '香港'
  return `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: q })}`
}

const REGION_KEYWORDS: { region: DateRegion; patterns: [RegExp, string][] }[] = [
  {
    region: 'islands',
    patterns: [
      [/東涌|tung chung/i, '東涌'],
      [/大澳|tai o/i, '大澳'],
      [/梅窩|mui wo/i, '梅窩'],
      [/愉景灣|discovery bay/i, '愉景灣'],
      [/長洲|cheung chau/i, '長洲'],
      [/南丫島|lamma/i, '南丫島'],
      [/坪洲|peng chau/i, '坪洲'],
      [/大嶼山|赤鱲角|lantau|airport/i, '大嶼山'],
      [/離島|outlying islands/i, ''],
    ],
  },
  {
    region: 'hk',
    patterns: [
      [/堅尼地城|kennedy town/i, '堅尼地城'],
      [/西營盤|西環|sai ying pun/i, '西環'],
      [/上環|sheung wan/i, '上環'],
      [/中環|金鐘|蘭桂坊|蘇豪|central|admiralty|soho/i, '中環'],
      [/山頂|the peak/i, '山頂'],
      [/灣仔|wan chai/i, '灣仔'],
      [/銅鑼灣|causeway bay/i, '銅鑼灣'],
      [/跑馬地|happy valley/i, '跑馬地'],
      [/大坑|天后|tai hang|tin hau/i, '大坑'],
      [/北角|炮台山|north point/i, '北角'],
      [/鰂魚涌|太古|西灣河|quarry bay|tai koo/i, '太古'],
      [/筲箕灣|柴灣|杏花邨|shau kei wan|chai wan/i, '筲箕灣'],
      [/赤柱|淺水灣|石澳|stanley|repulse bay|shek o/i, '南區'],
      [/香港仔|鴨脷洲|黃竹坑|aberdeen|ap lei chau|wong chuk hang/i, '南區'],
      [/香港島|港島|hong kong island/i, ''],
    ],
  },
  {
    region: 'kln',
    patterns: [
      [/西九龍|西九|west kowloon/i, '西九龍'],
      [/尖沙咀|尖東|tsim sha tsui/i, '尖沙咀'],
      [/佐敦|油麻地|jordan|yau ma tei/i, '油麻地'],
      [/旺角|太子|mong kok|prince edward/i, '旺角'],
      [/大角咀|tai kok tsui/i, '大角咀'],
      [/深水埗|長沙灣|荔枝角|美孚|sham shui po|cheung sha wan|lai chi kok/i, '深水埗'],
      [/紅磡|黃埔|土瓜灣|hung hom|whampoa|to kwa wan/i, '紅磡'],
      [/何文田|ho man tin/i, '何文田'],
      [/九龍塘|九龍城|啟德|kowloon tong|kowloon city|kai tak/i, '九龍城'],
      [/黃大仙|鑽石山|樂富|wong tai sin|diamond hill/i, '黃大仙'],
      [/九龍灣|牛頭角|觀塘|藍田|kowloon bay|kwun tong/i, '觀塘'],
      [/九龍|kowloon/i, ''],
    ],
  },
  {
    region: 'nt',
    patterns: [
      [/西貢|清水灣|sai kung|clear water bay/i, '西貢'],
      [/將軍澳|坑口|寶琳|調景嶺|康城|tseung kwan o/i, '將軍澳'],
      [/沙田|大圍|火炭|馬鞍山|sha tin|tai wai|ma on shan/i, '沙田'],
      [/大埔|tai po/i, '大埔'],
      [/粉嶺|上水|fanling|sheung shui/i, '北區'],
      [/元朗|天水圍|yuen long|tin shui wai/i, '元朗'],
      [/屯門|tuen mun/i, '屯門'],
      [/荃灣|深井|tsuen wan/i, '荃灣'],
      [/葵涌|葵芳|青衣|kwai chung|kwai fong|tsing yi/i, '葵青'],
      [/新界|new territories/i, ''],
    ],
  },
  {
    region: 'overseas',
    patterns: [
      [/東京|tokyo/i, '東京'],
      [/大阪|osaka/i, '大阪'],
      [/京都|kyoto/i, '京都'],
      [/福岡|fukuoka/i, '福岡'],
      [/札幌|北海道|hokkaido|sapporo/i, '北海道'],
      [/沖繩|okinawa/i, '沖繩'],
      [/台北|臺北|taipei/i, '台北'],
      [/台中|高雄|台灣|臺灣|taiwan/i, '台灣'],
      [/首爾|釜山|濟州|韓國|korea|seoul/i, '韓國'],
      [/曼谷|清邁|泰國|thailand|bangkok/i, '泰國'],
      [/澳門|macau|macao/i, '澳門'],
      [/深圳|廣州|珠海|上海|北京|china/i, '內地'],
      [/日本|japan/i, '日本'],
      [/新加坡|singapore/i, '新加坡'],
    ],
  },
]

/** 從 Google Maps 地址自動推斷香港四大區或海外地區。 */
export function inferRegionFromAddress(
  address: string,
  lat?: number | null,
  lng?: number | null,
): { region: DateRegion; customRegion: string } {
  const text = address.trim()
  for (const group of REGION_KEYWORDS) {
    for (const [re, sub] of group.patterns) {
      if (re.test(text)) return { region: group.region, customRegion: sub }
    }
  }
  // 若座標明顯喺香港範圍外（緯度 22.12–22.58，經度 113.80–114.45），判作海外
  if (typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng)) {
    const inHk = lat >= 22.12 && lat <= 22.58 && lng >= 113.8 && lng <= 114.45
    if (!inHk) return { region: 'overseas', customRegion: '' }
    if (lat < 22.295 && lng >= 114.11 && lng <= 114.26) return { region: 'hk', customRegion: '' }
    if (lat >= 22.295 && lat <= 22.345 && lng >= 114.14 && lng <= 114.24) return { region: 'kln', customRegion: '' }
    if (lng < 114.08 && lat < 22.34) return { region: 'islands', customRegion: '' }
    return { region: 'nt', customRegion: '' }
  }
  return { region: 'hk', customRegion: '' }
}

/** 計算有幾多位家庭成員點咗「想去」心心。 */
export function wantCount(place: Pick<DatePlace, 'wants'>, members: string[]): number {
  const validMembers = new Set(members)
  return Object.entries(place.wants ?? {}).filter(([uid, v]) => v === true && (validMembers.size === 0 || validMembers.has(uid))).length
}

/** 是否兩位成員都點咗「想去」❤️❤️（家庭須有 2 位成員）。 */
export function isMutualWant(place: Pick<DatePlace, 'wants'>, members: string[]): boolean {
  if (members.length < 2) return false
  return members.every((uid) => place.wants?.[uid] === true)
}

const ms = (t: { toMillis(): number } | null | undefined) => t?.toMillis?.() ?? 0

/** 篩選並排序約會地點。想去頁以「雙方都想去」優先，已去過頁以最新去過日期優先。 */
export function filterDatePlaces(places: DatePlace[], filter: DateFilter, members: string[]): DatePlace[] {
  const filtered = places.filter((p) => {
    if (p.status !== filter.status) return false
    if (filter.category !== 'all' && p.category !== filter.category) return false
    if (filter.region !== 'all' && p.region !== filter.region) return false
    if (filter.mutualOnly && !isMutualWant(p, members)) return false
    return true
  })

  return filtered.sort((a, b) => {
    if (filter.status === 'visited') {
      const dateCmp = (b.visitedDate ?? '').localeCompare(a.visitedDate ?? '')
      if (dateCmp !== 0) return dateCmp
      return (ms(b.updatedAt) || ms(b.createdAt)) - (ms(a.updatedAt) || ms(a.createdAt))
    }
    const mutualCmp = Number(isMutualWant(b, members)) - Number(isMutualWant(a, members))
    if (mutualCmp !== 0) return mutualCmp
    const countCmp = wantCount(b, members) - wantCount(a, members)
    if (countCmp !== 0) return countCmp
    return ms(b.createdAt) - ms(a.createdAt)
  })
}

export interface DrawOptions {
  category: DateCategory | 'all'
  region: DateRegion | 'all'
  mutualOnly: boolean
  /** 上一次抽中的 id；當候選 pool >= 2 時自動避開重複。 */
  excludeId?: string | null
}

/** 隨機抽籤「今日去邊度？」：只從 status === 'want' 中按條件抽出。 */
export function pickRandomPlace(
  places: DatePlace[],
  opts: DrawOptions,
  members: string[],
  rng: () => number = Math.random,
): { picked: DatePlace | null; poolCount: number } {
  const pool = places.filter((p) => {
    if (p.status !== 'want') return false
    if (opts.category !== 'all' && p.category !== opts.category) return false
    if (opts.region !== 'all' && p.region !== opts.region) return false
    if (opts.mutualOnly && !isMutualWant(p, members)) return false
    return true
  })

  if (pool.length === 0) return { picked: null, poolCount: 0 }
  const candidates = pool.length > 1 && opts.excludeId ? pool.filter((p) => p.id !== opts.excludeId) : pool
  const effective = candidates.length > 0 ? candidates : pool
  const idx = Math.min(effective.length - 1, Math.max(0, Math.floor(rng() * effective.length)))
  return { picked: effective[idx], poolCount: pool.length }
}

/** 清理單份打卡簡評資料。 */
export function normalizeReview(input: Partial<DateReview>): DateReview {
  const rating = typeof input.rating === 'number' && Number.isInteger(input.rating) && input.rating >= 1 && input.rating <= 5
    ? input.rating
    : null
  const revisit: RevisitChoice | null = input.revisit === 'yes' || input.revisit === 'maybe' || input.revisit === 'no'
    ? input.revisit
    : null
  const comment = (input.comment ?? '').trim().slice(0, MAX_COMMENT)
  return { rating, revisit, comment, updatedAt: Date.now() }
}

/** 清理新增／編輯輸入欄位，確保符合 Firestore 規則。 */
export function sanitizeDatePlaceInput(input: DatePlaceInput): DatePlaceInput {
  const normUrl = input.sourceUrl.trim() ? (normalizeExternalUrl(input.sourceUrl) ?? '') : ''
  return {
    name: input.name.trim().slice(0, MAX_NAME),
    category: CATEGORY_MAP[input.category] ? input.category : 'other',
    region: REGION_MAP[input.region] ? input.region : 'hk',
    customRegion: input.customRegion.trim().slice(0, MAX_CUSTOM_REGION),
    address: input.address.trim().slice(0, MAX_ADDRESS),
    sourceUrl: normUrl,
    placeId: input.placeId ? input.placeId.trim().slice(0, 128) : null,
    lat: typeof input.lat === 'number' && Number.isFinite(input.lat) && input.lat >= -90 && input.lat <= 90 ? input.lat : null,
    lng: typeof input.lng === 'number' && Number.isFinite(input.lng) && input.lng >= -180 && input.lng <= 180 ? input.lng : null,
    note: input.note.trim().slice(0, MAX_NOTE),
  }
}

/** 建立寫入 Firestore 的新約會地點文件（建立者預設點亮「想去」心心）。 */
export function newDatePlaceDoc(uid: string, input: DatePlaceInput, nowToken: unknown) {
  const clean = sanitizeDatePlaceInput(input)
  return {
    ...clean,
    status: 'want' as DateStatus,
    wants: { [uid]: true },
    visitedDate: null,
    reviews: {},
    createdBy: uid,
    createdAt: nowToken,
    updatedAt: nowToken,
  }
}

/** 一鍵加入日曆約會：復用現有 TaskInput 模型（指派給 'both'，直接出現在共享行事曆）。 */
export function buildCalendarTaskInput(
  place: Pick<DatePlace, 'name' | 'address' | 'region' | 'customRegion' | 'sourceUrl' | 'placeId' | 'lat' | 'lng' | 'note'>,
  opts: { date: string; time?: string; title?: string; extraNote?: string },
): TaskInput {
  const time = opts.time?.trim() ?? ''
  const baseTitle = opts.title?.trim() || `約會：${place.name.trim()}`
  const title = (time && !baseTitle.startsWith(time) ? `${time} ${baseTitle}` : baseTitle).slice(0, 120)

  const lines: string[] = []
  const area = regionDisplay(place)
  if (place.address.trim()) lines.push(`📍 ${place.address.trim()}`)
  else if (area) lines.push(`📍 ${area}`)
  const link = normalizeExternalUrl(place.sourceUrl) ?? buildMapsNavUrl(place)
  if (link) lines.push(link)
  const noteText = (opts.extraNote !== undefined ? opts.extraNote : place.note).trim()
  if (noteText) lines.push(noteText)

  return {
    title,
    note: lines.join('\n').slice(0, 500),
    assignee: 'both',
    dueDate: opts.date.trim() || null,
    urgent: false,
    repeat: null,
  }
}

/** 一鍵分享到二人聊天室：組合清晰訊息文字（符合 1000 字上限）。 */
export function buildShareChatText(
  place: Pick<DatePlace, 'name' | 'category' | 'region' | 'customRegion' | 'address' | 'sourceUrl' | 'placeId' | 'lat' | 'lng' | 'note'>,
  opts?: { fromDraw?: boolean },
): string {
  const cat = categoryInfo(place.category)
  const area = regionDisplay(place)
  const head = opts?.fromDraw
    ? `🎲 今日抽中呢度！📍 ${place.name.trim()}`
    : `不如去呢度？📍 ${place.name.trim()}`
  const lines = [head, `${cat.emoji} ${cat.label} · ${area}`]
  if (place.address.trim()) lines.push(`地址：${place.address.trim()}`)
  if (place.note.trim()) lines.push(`備註：${place.note.trim()}`)
  const source = normalizeExternalUrl(place.sourceUrl)
  const nav = buildMapsNavUrl(place)
  if (source && source !== nav) {
    lines.push(`來源：${source}`)
  }
  lines.push(`地圖：${nav}`)
  return lines.join('\n').slice(0, MAX_CHAT_TEXT)
}
