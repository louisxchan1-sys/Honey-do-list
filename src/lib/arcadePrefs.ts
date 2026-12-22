// 小遊戲 2.0 偏好設定：全開放外觀主題（每款 3 套免費即時切換）與首次可跳過互動教學狀態。
import type { GameId } from './games'

export type RefinedGameId = 'gomoku' | 'connect4' | 'cattap' | 'pinball' | 'memory' | 'numrace' | 'klondike' | 'draw'

export interface ThemeOption {
  id: string
  name: string
  swatch: [string, string]
}

export const GAME_THEMES: Record<RefinedGameId, readonly ThemeOption[]> = {
  gomoku: [
    { id: 'bamboo', name: '竹影原木', swatch: ['#ddb87d', '#5c7c57'] },
    { id: 'sakura', name: '夜櫻深木', swatch: ['#4a3138', '#f2a7bd'] },
    { id: 'celadon', name: '青瓷石台', swatch: ['#b8d1c8', '#3e6259'] },
  ],
  connect4: [
    { id: 'creamWood', name: '奶油木', swatch: ['#e3b982', '#d9534f'] },
    { id: 'neonBlue', name: '霓虹藍', swatch: ['#2462b8', '#ff4d9e'] },
    { id: 'sakuraCandy', name: '櫻花糖果', swatch: ['#e890a8', '#52b89a'] },
  ],
  cattap: [
    { id: 'matsuri', name: '夏日祭典', swatch: ['#c83e2b', '#f8b948'] },
    { id: 'hanabi', name: '花火夜市', swatch: ['#1e2749', '#ff9f43'] },
    { id: 'matcha', name: '抹茶茶屋', swatch: ['#557a55', '#e7cf9b'] },
  ],
  pinball: [
    { id: 'cyber', name: '賽博霓虹', swatch: ['#0b132b', '#00f0ff'] },
    { id: 'cosmic', name: '星際紫光', swatch: ['#1c1138', '#c86bfa'] },
    { id: 'classic', name: '經典街機', swatch: ['#251116', '#ff4757'] },
  ],
  memory: [
    { id: 'royal', name: '皇室金貓', swatch: ['#2c223d', '#eab308'] },
    { id: 'matcha', name: '抹茶和風', swatch: ['#3e6850', '#e7d5a8'] },
    { id: 'starry', name: '星空夢幻', swatch: ['#1b2355', '#c084fc'] },
  ],
  numrace: [
    { id: 'quantum', name: '量子青藍', swatch: ['#0b1730', '#00f0ff'] },
    { id: 'cyberAmber', name: '賽博琥珀', swatch: ['#24170a', '#f59e0b'] },
    { id: 'nebula', name: '星雲紫電', swatch: ['#1e1038', '#e879f9'] },
  ],
  klondike: [
    { id: 'felt', name: '經典綠絨', swatch: ['#1d6b34', '#f4e6c8'] },
    { id: 'midnight', name: '午夜絲絨', swatch: ['#16264a', '#93c5fd'] },
    { id: 'teahouse', name: '暖木茶室', swatch: ['#5c3b25', '#f2d3a2'] },
  ],
  draw: [
    { id: 'warmWood', name: '暖木畫室', swatch: ['#d8a979', '#fbf6ec'] },
    { id: 'ricePaper', name: '宣紙茶屋', swatch: ['#7d9a7b', '#f8f4e8'] },
    { id: 'atelierNight', name: '星夜畫廊', swatch: ['#252c4a', '#f4c76b'] },
  ],
}

export interface TutorialStep {
  icon: string
  title: string
  desc: string
}

export const GAME_TUTORIALS: Record<RefinedGameId, readonly TutorialStep[]> = {
  gomoku: [
    { icon: '🪵', title: '預覽確認落子', desc: '先點選棋盤空位放大預覽，再按確認（或重按同一點）落子，避免手機誤觸。' },
    { icon: '⚖️', title: '三檔難度差異', desc: '輕鬆附活三／沖四提示與每方 1 次悔棋；標準 15×15 四連警示；高手啟用連珠黑棋禁手。' },
    { icon: '⛔', title: '黑棋禁手（高手）', desc: '高手局輪到黑棋時，長連、四四及活三三三禁手格會標示禁止落子；白棋不受限。' },
  ],
  connect4: [
    { icon: '🎯', title: '選欄投入棋子', desc: '點按上方或棋架任意一欄，棋子會依重力加速下墜並回彈着陸，先連成四子勝出。' },
    { icon: '🔽', title: '底部彈出（高手）', desc: '高手 8×7 盤面可切換「彈出底子」或點選最底行己方棋子將其彈出，整列下墜重排。' },
    { icon: '🏆', title: '同時四連判定', desc: '若彈出底子令雙方同時連成四子，由主動彈出的一方勝出。' },
  ],
  cattap: [
    { icon: '🏮', title: '連擊與倍率', desc: '連續拍中祭典貓咪累積 Combo，最高提升至 ×4 得分倍率！' },
    { icon: '🥫', title: '黃金罐頭與陷阱', desc: '拍中閃亮黃金罐頭得高分；避開睡貓炸彈（誤拍扣 20 分並歸零連擊）。' },
    { icon: '🔥', title: '狂熱時間（Fever）', desc: '最後 10 秒全場發光，所有正分自動雙倍；高手局更會出現閃位假動作貓！' },
  ],
  pinball: [
    { icon: '🕹️', title: '同台上下對打', desc: '你永遠防守下方球門、進攻上方對手球門。點擊左／右半屏或下方雙鍵獨立操控左右擋板。' },
    { icon: '⚡', title: '中央機關與道具', desc: '善用三組霓虹彈力蘑菇與左右斜角墊變線，命中中央道具圈可觸發雙球、火球及擋板變化。' },
    { icon: '🏁', title: '勝負條件', desc: '先攻破對方球門 5 球即勝；若滿 90 秒則由領先方勝出（同分記和局）。' },
  ],
  memory: [
    { icon: '🃏', title: '對了續翻＋連對倍率', desc: '雙方輪流翻開兩張貓咪收藏卡，配對成功即刻加分並繼續翻；連續配對可觸發 ×2 至 ×4 倍率！' },
    { icon: '👁️', title: '貓眼透視（標準／高手）', desc: '配對「貓眼透視」卡可自選 2 張未翻卡片偷看 1.5 秒，只有你能看見牌面。' },
    { icon: '🔀', title: '搗蛋換位與限時（高手）', desc: '高手 5×4 局配對「搗蛋換位」會令兩張未翻卡片動畫互換，並設每步 12 秒倒數。' },
  ],
  numrace: [
    { icon: '⚡', title: '極速瞄準與連擊充能', desc: '依頂部目標區提示快速點擊電子按鍵格，連續命中填滿雷射充能條；按錯會紅閃並加罰秒數。' },
    { icon: '🎛️', title: '三檔難度變化', desc: '輕鬆 1–16 大格；標準 1–25 帶色彩干擾；高手涵蓋逆序、雙色奇偶交替及心算目標題。' },
    { icon: '🏁', title: '雙人同題比快', desc: '雙方使用同一公平種子盤面與題目序列，總用時（含罰秒）較快者勝出。' },
  ],
  klondike: [
    { icon: '🃏', title: '點選或拖放移牌', desc: '單擊選取牌張（或整疊明牌）再點落點移動；再點同一張牌自動移往合法收牌位或牌列；亦可直接拖放。' },
    { icon: '♠️', title: '經典規則與一鍵收牌', desc: '七列紅黑交替降序疊牌，空列只放 K；四門同花色 A 至 K 收齊。全部明牌打開後即可「一鍵收牌」。' },
    { icon: '🤝', title: '同牌序對戰／共用合作', desc: '保證可解牌序！對戰各自比快清場或比收牌數；合作共用同一副牌枱即時同步協力清牌。' },
  ],
  draw: [
    { icon: '🎨', title: '全套繪本畫具', desc: '支援鉛筆、半透明圓頭麥克筆、噴霧筆、橡皮擦與油漆桶填色，配 12 色色盤與復原／重做。' },
    { icon: '🎬', title: '即時同步與高速回放', desc: '即時對戰會同步筆觸與填色到對方畫面；每題完成後皆可高速重播整段繪製過程。' },
    { icon: '🖼️', title: '收藏至雙人畫廊', desc: '純合作無勝負無彩頭，隨時一鍵把心水作品存入兩人專屬「雙人畫廊」重溫與回放。' },
  ],
}

export function isRefinedGame(g: GameId): g is RefinedGameId {
  return g === 'gomoku' || g === 'connect4' || g === 'cattap' || g === 'pinball' || g === 'memory' || g === 'numrace' || g === 'klondike' || g === 'draw'
}

const themeKey = (g: RefinedGameId) => `arcade2-theme-${g}`
const tutKey = (g: RefinedGameId) => `arcade2-tut-seen-${g}`

export function getSavedTheme(g: RefinedGameId): string {
  const list = GAME_THEMES[g]
  try {
    const saved = localStorage.getItem(themeKey(g))
    if (saved && list.some((t) => t.id === saved)) return saved
  } catch {
    // 略過儲存存取異常
  }
  return list[0].id
}

export function saveTheme(g: RefinedGameId, id: string): void {
  try {
    localStorage.setItem(themeKey(g), id)
  } catch {
    // 略過
  }
}

export function hasSeenTutorial(g: RefinedGameId): boolean {
  try {
    return localStorage.getItem(tutKey(g)) === '1'
  } catch {
    return true
  }
}

export function markTutorialSeen(g: RefinedGameId): void {
  try {
    localStorage.setItem(tutKey(g), '1')
  } catch {
    // 略過
  }
}
