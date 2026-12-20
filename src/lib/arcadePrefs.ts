// 小遊戲 2.0 偏好設定：全開放外觀主題（每款 3 套免費即時切換）與首次可跳過互動教學狀態。
import type { GameId } from './games'

export type RefinedGameId = 'gomoku' | 'connect4' | 'cattap' | 'pinball'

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
    { id: 'creamWood', name: '復古奶油木', swatch: ['#e3b982', '#d9534f'] },
    { id: 'neonBlue', name: '霓虹透明藍', swatch: ['#2462b8', '#ff4d9e'] },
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
    { id: 'classic', name: '經典街機紅', swatch: ['#251116', '#ff4757'] },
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
}

export function isRefinedGame(g: GameId): g is RefinedGameId {
  return g === 'gomoku' || g === 'connect4' || g === 'cattap' || g === 'pinball'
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
