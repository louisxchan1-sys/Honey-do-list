// 四連棋引擎：7×6 與 8×7 規格、重力落子、三連危急提示，以及高手「底部彈出（Pop Out）」重排與雙重四連判定。
import type { Difficulty } from './gomoku.ts'

export interface Connect4Spec {
  w: number
  h: number
  need: number
  moveMs: number
  hint: boolean
  popOut: boolean
}

export const CONNECT4_CONFIG: Record<Difficulty, Connect4Spec> = {
  easy: { w: 7, h: 6, need: 4, moveMs: 25_000, hint: true, popOut: false },
  standard: { w: 7, h: 6, need: 4, moveMs: 15_000, hint: false, popOut: false },
  expert: { w: 8, h: 7, need: 4, moveMs: 12_000, hint: false, popOut: true },
}

export function connect4Spec(difficulty: Difficulty, existingBoard?: string): Connect4Spec {
  const cfg = CONNECT4_CONFIG[difficulty]
  if (existingBoard) {
    if (existingBoard.length === 42) return { ...cfg, w: 7, h: 6 }
    if (existingBoard.length === 56) return { ...cfg, w: 8, h: 7 }
  }
  return cfg
}

export function dropRow(board: string, w: number, h: number, col: number): number {
  if (col < 0 || col >= w) return -1
  for (let y = h - 1; y >= 0; y--) {
    if (board[y * w + col] === '.') return y
  }
  return -1
}

export function canPopOut(board: string, w: number, h: number, col: number, mark: string): boolean {
  if (col < 0 || col >= w) return false
  return board[(h - 1) * w + col] === mark
}

/** 將 col 欄最底格棋子彈出，該整列上方棋子逐格下墜一格，頂格補空。 */
export function applyPopOut(board: string, w: number, h: number, col: number): string {
  const cells = [...board]
  for (let y = h - 1; y > 0; y--) {
    cells[y * w + col] = cells[(y - 1) * w + col]
  }
  cells[col] = '.'
  return cells.join('')
}

const DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
]

/** 掃描整個棋盤尋找某方的四連座標（用於 Pop Out 後整列重排判定）。 */
export function findConnect4WinLine(board: string, w: number, h: number, mark: string, need = 4): number[] | null {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (board[y * w + x] !== mark) continue
      for (const [dx, dy] of DIRS) {
        const line = [y * w + x]
        let nx = x + dx
        let ny = y + dy
        while (nx >= 0 && nx < w && ny >= 0 && ny < h && board[ny * w + nx] === mark) {
          line.push(ny * w + nx)
          nx += dx
          ny += dy
        }
        if (line.length >= need) return line
      }
    }
  }
  return null
}

/** 由剛落子位置 idx 尋找四連座標。 */
export function findConnect4WinAt(board: string, w: number, h: number, idx: number, need = 4): number[] | null {
  const mark = board[idx]
  if (!mark || mark === '.') return null
  const x0 = idx % w
  const y0 = Math.floor(idx / w)
  for (const [dx, dy] of DIRS) {
    const neg: number[] = []
    let x = x0 - dx
    let y = y0 - dy
    while (x >= 0 && x < w && y >= 0 && y < h && board[y * w + x] === mark) {
      neg.push(y * w + x)
      x -= dx
      y -= dy
    }
    neg.reverse()
    const pos: number[] = []
    x = x0 + dx
    y = y0 + dy
    while (x >= 0 && x < w && y >= 0 && y < h && board[y * w + x] === mark) {
      pos.push(y * w + x)
      x += dx
      y += dy
    }
    const line = [...neg, idx, ...pos]
    if (line.length >= need) return line
  }
  return null
}

/**
 * 處理底部彈出後的勝負：
 * - 若雙方同時形成四連，判主動彈出者（activeMark）勝出。
 * - 若僅其中一方形成四連，判該方勝出。
 */
export function evaluatePopOutOutcome(
  board: string,
  w: number,
  h: number,
  activeMark: 'a' | 'b',
): { winnerMark: 'a' | 'b' | null; winLine: number[] | null } {
  const oppMark: 'a' | 'b' = activeMark === 'a' ? 'b' : 'a'
  const activeLine = findConnect4WinLine(board, w, h, activeMark)
  if (activeLine) return { winnerMark: activeMark, winLine: activeLine }
  const oppLine = findConnect4WinLine(board, w, h, oppMark)
  if (oppLine) return { winnerMark: oppMark, winLine: oppLine }
  return { winnerMark: null, winLine: null }
}

export interface Connect4Threat {
  col: number
  row: number
  idx: number
  sides: ('a' | 'b')[]
}

/** 輕鬆模式提示：找出投子即可立即四連的三連危急落點。 */
export function findConnect4Threats(board: string, w: number, h: number): Connect4Threat[] {
  const out: Connect4Threat[] = []
  for (let col = 0; col < w; col++) {
    const row = dropRow(board, w, h, col)
    if (row < 0) continue
    const idx = row * w + col
    const sides: ('a' | 'b')[] = []
    for (const side of ['a', 'b'] as const) {
      const next = board.slice(0, idx) + side + board.slice(idx + 1)
      if (findConnect4WinAt(next, w, h, idx)) sides.push(side)
    }
    if (sides.length) out.push({ col, row, idx, sides })
  }
  return out
}

/** 將 Pop Out 欄位編碼為負數 cell（-1 對應第 0 欄）。 */
export const encodePopCell = (col: number) => -(col + 1)
export const decodePopCell = (cell: number) => -cell - 1
