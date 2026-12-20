// 你畫我猜 2.0 與雙人畫廊純引擎：五種畫具、Flood Fill、Undo/Redo、精簡筆觸序列化與三級詞庫（含港式地道詞／潮語）。
import type { Difficulty } from './gomoku.ts'

export type DrawTool = 'pencil' | 'marker' | 'spray' | 'eraser' | 'fill'

export const CANVAS_SIZE = 320
export const MAX_DRAW_JSON_CHARS = 45_000
export const GALLERY_MAX_OPS_CHARS = 70_000
export const GALLERY_MAX_THUMB_CHARS = 80_000

/** 精選繪本 12 色色盤。 */
export const DRAW_PALETTE = [
  '#262220', // 墨黑
  '#ffffff', // 純白
  '#e04f47', // 番茄紅
  '#f08c3a', // 蜜柑橙
  '#f4c842', // 暖陽黃
  '#529e66', // 抹茶綠
  '#3ca6c4', // 湖水藍
  '#3d63b8', // 牛仔藍
  '#8c63c7', // 薰衣草紫
  '#e87ca8', // 櫻花粉
  '#8f5a38', // 焦糖棕
  '#989088', // 暖灰
] as const

export const DRAW_PALETTE_NAMES = [
  '墨黑', '純白', '番茄紅', '蜜柑橙', '暖陽黃', '抹茶綠',
  '湖水藍', '牛仔藍', '薰衣草紫', '櫻花粉', '焦糖棕', '暖灰',
] as const

/** 4 檔筆觸粗細（px @ 320px 基準畫布）。 */
export const DRAW_WIDTHS = [3, 7, 14, 24] as const

/** 筆觸與填色指令（精簡鍵名控制 Firestore 文件體積）。 */
export type DrawStrokeOp = {
  t: 'p' | 'm' | 's' | 'e'
  /** 色盤索引 0..11 */
  c: number
  /** 粗細索引 0..3 */
  w: number
  /** 差值編碼點陣：[x0, y0, ms0, dx1, dy1, dms1, ...]（座標 0..320） */
  d: number[]
}

export type DrawFillOp = {
  t: 'f'
  c: number
  x: number
  y: number
  ms: number
}

export type DrawClearOp = {
  t: 'x'
  ms: number
}

export type DrawOp = DrawStrokeOp | DrawFillOp | DrawClearOp

export interface DrawPayloadV2 {
  v: 2
  ops: DrawOp[]
}

export function toolToCode(tool: Exclude<DrawTool, 'fill'>): DrawStrokeOp['t'] {
  if (tool === 'pencil') return 'p'
  if (tool === 'marker') return 'm'
  if (tool === 'spray') return 's'
  return 'e'
}

export function encodeStrokePoints(pts: readonly [number, number, number][]): number[] {
  if (!pts.length) return []
  const out: number[] = [Math.round(pts[0][0]), Math.round(pts[0][1]), Math.max(0, Math.round(pts[0][2]))]
  let lx = out[0]
  let ly = out[1]
  let lt = out[2]
  for (let i = 1; i < pts.length; i++) {
    const x = Math.round(pts[i][0])
    const y = Math.round(pts[i][1])
    const t = Math.max(lt, Math.round(pts[i][2]))
    out.push(x - lx, y - ly, t - lt)
    lx = x
    ly = y
    lt = t
  }
  return out
}

export function decodeStrokePoints(d: readonly number[]): [number, number, number][] {
  if (d.length < 3) return []
  const pts: [number, number, number][] = []
  let x = d[0]
  let y = d[1]
  let t = d[2]
  pts.push([x, y, t])
  for (let i = 3; i + 2 < d.length; i += 3) {
    x += d[i]
    y += d[i + 1]
    t += d[i + 2]
    pts.push([x, y, t])
  }
  return pts
}

/** 將指令序列化並嚴格控制在安全位元組上限內，避免超出 Firestore 文件限制。 */
export function serializeDrawOps(ops: readonly DrawOp[], maxChars = MAX_DRAW_JSON_CHARS): string {
  const payload: DrawPayloadV2 = { v: 2, ops: [...ops] }
  let json = JSON.stringify(payload)
  if (json.length <= maxChars) return json

  // 超長時優先精簡點密度（每條線隔點抽樣，保留首尾點與填色指令）
  const thinned: DrawOp[] = ops.map((op) => {
    if (op.t === 'f' || op.t === 'x') return op
    const pts = decodeStrokePoints(op.d)
    if (pts.length <= 4) return op
    const kept = pts.filter((_, i) => i === 0 || i === pts.length - 1 || i % 2 === 0)
    return { ...op, d: encodeStrokePoints(kept) }
  })
  json = JSON.stringify({ v: 2, ops: thinned } satisfies DrawPayloadV2)
  if (json.length <= maxChars) return json

  // 極端情況：保留最新指令直至符合體積上限
  const trimmed = [...thinned]
  while (trimmed.length > 1 && JSON.stringify({ v: 2, ops: trimmed }).length > maxChars) {
    trimmed.shift()
  }
  return JSON.stringify({ v: 2, ops: trimmed } satisfies DrawPayloadV2)
}

/** 解析 v2 筆觸指令，同時向下兼容 v1 原始座標陣列。 */
export function parseDrawPayload(raw: string | undefined | null): DrawOp[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && (parsed as DrawPayloadV2).v === 2) {
      const ops = (parsed as DrawPayloadV2).ops
      return Array.isArray(ops) ? ops : []
    }
    // 兼容 v1：[[[x,y,ms], ...]]（原座標為 0..1000）
    if (Array.isArray(parsed)) {
      const ops: DrawOp[] = []
      for (const s of parsed) {
        if (!Array.isArray(s) || !s.length) continue
        const pts: [number, number, number][] = s
          .filter((p): p is [number, number, number] => Array.isArray(p) && p.length >= 3)
          .map(([x, y, ms]) => [Math.round((x * CANVAS_SIZE) / 1000), Math.round((y * CANVAS_SIZE) / 1000), Math.round(ms)])
        if (pts.length) ops.push({ t: 'p', c: 0, w: 0, d: encodeStrokePoints(pts) })
      }
      return ops
    }
  } catch {
    return []
  }
  return []
}

export function drawTotalDurationMs(ops: readonly DrawOp[]): number {
  let maxMs = 0
  for (const op of ops) {
    if (op.t === 'f' || op.t === 'x') {
      if (op.ms > maxMs) maxMs = op.ms
    } else {
      const pts = decodeStrokePoints(op.d)
      const last = pts[pts.length - 1]
      if (last && last[2] > maxMs) maxMs = last[2]
    }
  }
  return maxMs
}

// ---------- Undo / Redo 狀態管理 ----------

export interface DrawHistory {
  past: DrawOp[][]
  present: DrawOp[]
  future: DrawOp[][]
}

export function createDrawHistory(initial: DrawOp[] = []): DrawHistory {
  return { past: [], present: [...initial], future: [] }
}

export function pushDrawOp(h: DrawHistory, op: DrawOp): DrawHistory {
  const past = [...h.past.slice(-39), h.present]
  return { past, present: [...h.present, op], future: [] }
}

export function undoDrawOp(h: DrawHistory): DrawHistory {
  if (!h.past.length) return h
  const prev = h.past[h.past.length - 1]
  return {
    past: h.past.slice(0, -1),
    present: prev,
    future: [h.present, ...h.future.slice(0, 39)],
  }
}

export function redoDrawOp(h: DrawHistory): DrawHistory {
  if (!h.future.length) return h
  const next = h.future[0]
  return {
    past: [...h.past, h.present],
    present: next,
    future: h.future.slice(1),
  }
}

export const canUndoDraw = (h: DrawHistory) => h.past.length > 0
export const canRedoDraw = (h: DrawHistory) => h.future.length > 0

// ---------- 確定性噴霧點陣（確保畫家、即時同步與高速回放畫面完全一致） ----------

export function sprayDots(opIndex: number, ptIndex: number, radius: number): { dx: number; dy: number; r: number }[] {
  let s = ((opIndex + 1) * 73856093) ^ ((ptIndex + 1) * 19349663)
  const next = () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822519) + 3266489917) >>> 0
    return s / 4294967296
  }
  const count = Math.max(8, Math.min(24, Math.round(radius * 1.4)))
  const dots: { dx: number; dy: number; r: number }[] = []
  for (let i = 0; i < count; i++) {
    const angle = next() * Math.PI * 2
    const dist = Math.sqrt(next()) * radius
    dots.push({
      dx: Math.cos(angle) * dist,
      dy: Math.sin(angle) * dist,
      r: 0.7 + next() * 1.2,
    })
  }
  return dots
}

// ---------- 油漆桶 Flood Fill（純像素演算法，支援 Node 單元測試與 Canvas 實作） ----------

export function hexToRgba(hex: string): [number, number, number, number] {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return [r, g, b, 255]
}

/**
 * 掃描線廣度優先油漆桶區域填色。
 * 回傳實際填色像素數（若起點越界或目標色與填充色相同則回傳 0）。
 */
export function floodFillImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  fillHex: string,
  tolerance = 36,
): number {
  const sx = Math.round(startX)
  const sy = Math.round(startY)
  if (sx < 0 || sx >= width || sy < 0 || sy >= height) return 0

  const [fr, fg, fb, fa] = hexToRgba(fillHex)
  const startPos = (sy * width + sx) * 4
  const tr = data[startPos]
  const tg = data[startPos + 1]
  const tb = data[startPos + 2]
  const ta = data[startPos + 3]

  if (Math.abs(tr - fr) <= 2 && Math.abs(tg - fg) <= 2 && Math.abs(tb - fb) <= 2 && Math.abs(ta - fa) <= 2) {
    return 0
  }

  const visited = new Uint8Array(width * height)
  const matches = (idx: number) => {
    const p = idx * 4
    return (
      Math.abs(data[p] - tr) <= tolerance &&
      Math.abs(data[p + 1] - tg) <= tolerance &&
      Math.abs(data[p + 2] - tb) <= tolerance &&
      Math.abs(data[p + 3] - ta) <= tolerance
    )
  }

  const stack: number[] = [sy * width + sx]
  let filled = 0

  while (stack.length > 0) {
    const cur = stack.pop()!
    if (visited[cur] || !matches(cur)) continue
    let lx = cur % width
    const y = Math.floor(cur / width)
    const rowBase = y * width

    while (lx > 0 && !visited[rowBase + lx - 1] && matches(rowBase + lx - 1)) lx--
    let rx = cur % width
    while (rx + 1 < width && !visited[rowBase + rx + 1] && matches(rowBase + rx + 1)) rx++

    let spanUp = false
    let spanDown = false
    for (let x = lx; x <= rx; x++) {
      const i = rowBase + x
      visited[i] = 1
      const p = i * 4
      data[p] = fr
      data[p + 1] = fg
      data[p + 2] = fb
      data[p + 3] = fa
      filled++

      if (y > 0) {
        const up = (y - 1) * width + x
        const ok = !visited[up] && matches(up)
        if (ok && !spanUp) {
          stack.push(up)
          spanUp = true
        } else if (!ok) {
          spanUp = false
        }
      }
      if (y + 1 < height) {
        const down = (y + 1) * width + x
        const ok = !visited[down] && matches(down)
        if (ok && !spanDown) {
          stack.push(down)
          spanDown = true
        } else if (!ok) {
          spanDown = false
        }
      }
    }
  }
  return filled
}

// ---------- 三級詞庫（輕鬆日常美食／標準生活動作／高手抽象成語與港式地道詞） ----------

export interface DrawWordEntry {
  word: string
  category: string
}

export interface DrawDifficultySpec {
  timeSec: number
  maxHints: number
  label: string
}

export const DRAW_DIFFICULTY_CONFIG: Record<Difficulty, DrawDifficultySpec> = {
  easy: { timeSec: 90, maxHints: 2, label: '90 秒 · 具體日常與美食 · 2 次提示' },
  standard: { timeSec: 75, maxHints: 1, label: '75 秒 · 進階生活場景與動作 · 1 次提示' },
  expert: { timeSec: 60, maxHints: 0, label: '60 秒 · 抽象詞、成語與港式潮語 · 無提示' },
}

export const DRAW_WORDS: Record<Difficulty, readonly DrawWordEntry[]> = {
  easy: [
    { word: '貓咪', category: '動物' }, { word: '雪糕', category: '美食' }, { word: '雨傘', category: '日常用品' },
    { word: '蛋糕', category: '美食' }, { word: '西瓜', category: '水果' }, { word: '眼鏡', category: '日常用品' },
    { word: '珍珠奶茶', category: '飲品' }, { word: '漢堡包', category: '美食' }, { word: '菠蘿包', category: '港式美食' },
    { word: '蛋撻', category: '港式美食' }, { word: '杯麵', category: '美食' }, { word: '朱古力', category: '零食' },
    { word: '壽司', category: '美食' }, { word: '魚蛋', category: '小食' }, { word: '咖啡', category: '飲品' },
    { word: '太陽', category: '自然' }, { word: '月亮', category: '自然' }, { word: '彩虹', category: '自然' },
    { word: '氣球', category: '派對' }, { word: '單車', category: '交通' }, { word: '飛機', category: '交通' },
    { word: '小巴', category: '港式交通' }, { word: '熊貓', category: '動物' }, { word: '企鵝', category: '動物' },
    { word: '蝴蝶', category: '動物' }, { word: '恐龍', category: '動物' }, { word: '牙刷', category: '日常用品' },
    { word: '枕頭', category: '家居' }, { word: '手錶', category: '配飾' }, { word: '鎖匙', category: '日常用品' },
    { word: '燈泡', category: '家居' }, { word: '鉛筆', category: '文具' }, { word: '雪人', category: '冬日' },
    { word: '摩天輪', category: '遊樂' }, { word: '士多啤梨', category: '水果' }, { word: '薯條', category: '小食' },
  ],
  standard: [
    { word: '行山', category: '戶外活動' }, { word: '露營', category: '戶外活動' }, { word: '打邊爐', category: '聚餐' },
    { word: '放煙花', category: '節慶' }, { word: '搭地鐵', category: '通勤' }, { word: '逛夜市', category: '旅遊' },
    { word: '切洋蔥', category: '下廚' }, { word: '踩滑板', category: '運動' }, { word: '潛水', category: '水上運動' },
    { word: '捉迷藏', category: '遊戲' }, { word: '夾公仔', category: '娛樂' }, { word: '唱K', category: '娛樂' },
    { word: '影貼紙相', category: '拍拖' }, { word: '煮公仔麵', category: '下廚' }, { word: '煲劇', category: '宅家' },
    { word: '遛狗', category: '日常動作' }, { word: '放風箏', category: '戶外活動' }, { word: '搭渡輪', category: '香港日常' },
    { word: '坐纜車', category: '旅遊' }, { word: '排隊買飛', category: '生活場景' }, { word: '洗碗', category: '家務' },
    { word: '拖地', category: '家務' }, { word: '趕返工', category: '生活場景' }, { word: '發白日夢', category: '狀態' },
    { word: '砌拼圖', category: '興趣' }, { word: '浸溫泉', category: '旅遊' }, { word: '打羽毛球', category: '運動' },
    { word: '換燈膽', category: '家居' }, { word: '搭叮叮', category: '香港日常' }, { word: '燒烤', category: '戶外活動' },
    { word: '剪頭髮', category: '日常' }, { word: '聽演唱會', category: '娛樂' }, { word: '捉蚊', category: '日常動作' },
    { word: '打卡影相', category: '日常動作' }, { word: '歎下午茶', category: '休閒' }, { word: '踩單車', category: '運動' },
  ],
  expert: [
    { word: '畫蛇添足', category: '成語' }, { word: '對牛彈琴', category: '成語' }, { word: '雞同鴨講', category: '港式成語' },
    { word: '一心二用', category: '成語' }, { word: '畫餅充饑', category: '成語' }, { word: '守株待兔', category: '成語' },
    { word: '掩耳盜鈴', category: '成語' }, { word: '井底之蛙', category: '成語' }, { word: '狐假虎威', category: '成語' },
    { word: '杯弓蛇影', category: '成語' }, { word: '佛系', category: '潮語' }, { word: '社恐', category: '潮語' },
    { word: '躺平', category: '潮語' }, { word: '世一', category: '港式潮語' }, { word: '走塑', category: '香港日常' },
    { word: '掃街', category: '港式地道' }, { word: '食花生', category: '港式地道' }, { word: '放飛機', category: '港式地道' },
    { word: '講呢啲', category: '港式地道' }, { word: '飲茶', category: '港式文化' }, { word: '歎世界', category: '港式地道' },
    { word: '大癲', category: '港式潮語' }, { word: '腦補', category: '潮語' }, { word: '執輸行頭', category: '港式俗語' },
    { word: '自由', category: '抽象概念' }, { word: '時間', category: '抽象概念' }, { word: '回憶', category: '抽象概念' },
    { word: '默契', category: '抽象概念' }, { word: '靈感', category: '抽象概念' }, { word: '壓力', category: '抽象概念' },
    { word: '幸福', category: '抽象概念' }, { word: '緣分', category: '抽象概念' }, { word: '拖延症', category: '生活概念' },
    { word: '儀式感', category: '生活概念' }, { word: '選擇困難', category: '生活概念' }, { word: '精神內耗', category: '潮語' },
  ],
}

export function allWordCategories(): Map<string, string> {
  const map = new Map<string, string>()
  for (const d of ['easy', 'standard', 'expert'] as const) {
    for (const item of DRAW_WORDS[d]) map.set(item.word, item.category)
  }
  return map
}

const WORD_CAT_MAP = allWordCategories()

export function wordCategoryOf(word: string): string {
  return WORD_CAT_MAP.get(word) ?? '自訂詞庫'
}

/** 依種子、難度與家庭自訂詞庫抽取 3 個不重複候選詞。 */
export function pickDrawChoices(seed: number, difficulty: Difficulty, customWords: readonly string[], count = 3): DrawWordEntry[] {
  let s = (seed ^ (difficulty === 'easy' ? 0x11 : difficulty === 'standard' ? 0x22 : 0x33)) >>> 0
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  const seen = new Set<string>()
  const pool: DrawWordEntry[] = []
  for (const w of customWords) {
    const trimmed = w.trim()
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed)
      pool.push({ word: trimmed, category: '自訂詞庫' })
    }
  }
  for (const entry of DRAW_WORDS[difficulty]) {
    if (!seen.has(entry.word)) {
      seen.add(entry.word)
      pool.push(entry)
    }
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, count)
}

/** 依難度與已用提示次數產生文字提示。 */
export function buildDrawHint(word: string, difficulty: Difficulty, hintsUsed: number): string | null {
  const max = DRAW_DIFFICULTY_CONFIG[difficulty].maxHints
  if (hintsUsed <= 0 || max <= 0) return null
  const chars = [...word]
  const cat = wordCategoryOf(word)
  if (hintsUsed === 1) return `分類：${cat}（${chars.length} 字）`
  return `分類：${cat} · 首字「${chars[0] ?? ''}」共 ${chars.length} 字`
}

const DECOY_POOL = '天地日月山水火花草雲雨風人心手口目耳車船魚鳥貓狗書筆米飯茶糖食飲行玩畫影笑夢氣電星海冰甜酸'

/** 產生猜題打亂字格（確保長詞如成語／6 字自訂詞皆有足夠干擾字）。 */
export function buildGuessTiles(word: string, seed: number): string[] {
  let s = (seed ^ 0x4a5b6c) >>> 0
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const chars = [...word]
  const total = Math.max(8, Math.min(12, chars.length + 4))
  const decoys = [...DECOY_POOL].filter((c) => !chars.includes(c))
  for (let i = decoys.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[decoys[i], decoys[j]] = [decoys[j], decoys[i]]
  }
  const out = [...chars, ...decoys.slice(0, Math.max(0, total - chars.length))]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// ---------- 雙人畫廊資料結構與驗證 ----------

export interface GalleryItem {
  id: string
  word: string
  difficulty: Difficulty
  drawer: string
  guesser: string
  guessedCorrect: boolean
  opsJson: string
  thumb: string
  matchId: string
  roundIdx: number
  savedBy: string
  createdAt?: { toMillis?: () => number } | null
}

export interface GalleryDraft {
  word: string
  difficulty: Difficulty
  drawer: string
  guesser: string
  guessedCorrect: boolean
  opsJson: string
  thumb: string
  matchId: string
  roundIdx: number
}

export function galleryDocId(matchId: string, roundIdx: number): string {
  return `${matchId}_r${roundIdx}`
}

export function validateGalleryDraft(draft: GalleryDraft): string | null {
  if (!draft.word || draft.word.length > 16) return '題目長度無效'
  if (!['easy', 'standard', 'expert'].includes(draft.difficulty)) return '難度無效'
  if (!draft.drawer || !draft.guesser) return '缺少畫家或猜題者'
  if (!draft.opsJson || draft.opsJson.length < 2 || draft.opsJson.length > GALLERY_MAX_OPS_CHARS) return '筆觸資料超限'
  if (draft.thumb.length > GALLERY_MAX_THUMB_CHARS) return '縮圖容量超限'
  if (!draft.matchId || draft.matchId.length > 64) return '對局編號無效'
  if (!Number.isInteger(draft.roundIdx) || draft.roundIdx < 0 || draft.roundIdx >= 10) return '回合索引無效'
  return null
}
