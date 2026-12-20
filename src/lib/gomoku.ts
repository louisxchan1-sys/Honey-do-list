// 五子棋引擎：三檔難度規格、活三／沖四威脅分析、正式連珠黑棋禁手（長連／四四／三三）與連線判定。

export type Difficulty = 'easy' | 'standard' | 'expert'

export interface GomokuSpec {
  size: number
  moveMs: number
  threats: 'both' | 'four' | 'none'
  undoLimit: number
  forbidden: boolean
}

export const GOMOKU_CONFIG: Record<Difficulty, GomokuSpec> = {
  easy: { size: 13, moveMs: 25_000, threats: 'both', undoLimit: 1, forbidden: false },
  standard: { size: 15, moveMs: 18_000, threats: 'four', undoLimit: 0, forbidden: false },
  expert: { size: 15, moveMs: 12_000, threats: 'none', undoLimit: 0, forbidden: true },
}

export const GOMOKU_AXES: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
]

/** 兼容舊版 v1（13×13）：如已有棋盤字串，優先按棋盤長度推算邊長。 */
export function gomokuSize(difficulty: Difficulty, existingBoard?: string): number {
  if (existingBoard) {
    const root = Math.round(Math.sqrt(existingBoard.length))
    if (root * root === existingBoard.length && (root === 13 || root === 15)) return root
  }
  return GOMOKU_CONFIG[difficulty].size
}

/** 星位點（天元與四角星位）。 */
export function gomokuStarPoints(size: number): number[] {
  const c = Math.floor(size / 2)
  const k = size === 15 ? 3 : 3
  const coords = [
    [k, k],
    [size - 1 - k, k],
    [k, size - 1 - k],
    [size - 1 - k, size - 1 - k],
    [c, c],
  ]
  return coords.map(([x, y]) => y * size + x)
}

function inBounds(x: number, y: number, size: number) {
  return x >= 0 && x < size && y >= 0 && y < size
}

function contiguousLine(cells: readonly string[], size: number, idx: number, dx: number, dy: number, ch: string): number[] {
  const x0 = idx % size
  const y0 = Math.floor(idx / size)
  if (cells[idx] !== ch) return []
  const neg: number[] = []
  let x = x0 - dx
  let y = y0 - dy
  while (inBounds(x, y, size) && cells[y * size + x] === ch) {
    neg.push(y * size + x)
    x -= dx
    y -= dy
  }
  neg.reverse()
  const pos: number[] = []
  x = x0 + dx
  y = y0 + dy
  while (inBounds(x, y, size) && cells[y * size + x] === ch) {
    pos.push(y * size + x)
    x += dx
    y += dy
  }
  return [...neg, idx, ...pos]
}

/** 找出最後一手形成的五連座標陣列；exactOnly 為 true 時（連珠黑棋）只認恰好五連。 */
export function findGomokuWinLine(board: string, size: number, idx: number, exactOnly = false): number[] | null {
  const ch = board[idx]
  if (!ch || ch === '.') return null
  const cells = [...board]
  for (const [dx, dy] of GOMOKU_AXES) {
    const line = contiguousLine(cells, size, idx, dx, dy, ch)
    if (exactOnly ? line.length === 5 : line.length >= 5) return line
  }
  return null
}

export type ForbiddenKind = 'overline' | 'four-four' | 'three-three'

export const FORBIDDEN_LABEL: Record<ForbiddenKind, string> = {
  overline: '長連禁手',
  'four-four': '四四禁手',
  'three-three': '三三禁手',
}

/** 檢查單條軸上於 idx 落子後，共形成多少個「四」（活四或沖四，含同軸雙跳四）。 */
function countAxisFours(cells: string[], size: number, idx: number, dx: number, dy: number, ch: string): number {
  const x0 = idx % size
  const y0 = Math.floor(idx / size)
  const winOffsets: number[] = []
  for (let d = -4; d <= 4; d++) {
    if (d === 0) continue
    const x = x0 + dx * d
    const y = y0 + dy * d
    if (!inBounds(x, y, size)) continue
    const e = y * size + x
    if (cells[e] !== '.') continue
    cells[e] = ch
    const line = contiguousLine(cells, size, e, dx, dy, ch)
    cells[e] = '.'
    if (line.length === 5 && line.includes(idx)) winOffsets.push(d)
  }
  if (winOffsets.length <= 1) return winOffsets.length
  // 若恰有兩個成五點且相距 5 格，中間 4 格全為黑子，即屬同一個直活四（_BBBB_），只計 1 個四。
  if (winOffsets.length === 2 && winOffsets[1] - winOffsets[0] === 5) {
    let allFour = true
    for (let d = winOffsets[0] + 1; d < winOffsets[1]; d++) {
      const x = x0 + dx * d
      const y = y0 + dy * d
      if (cells[y * size + x] !== ch) {
        allFour = false
        break
      }
    }
    if (allFour) return 1
  }
  return winOffsets.length
}

/** 判斷在已放 ch 的 cells 上，某點 e 落子後能否沿 (dx, dy) 形成包含 idx 的「直活四」（兩端皆空且不致長連）。 */
function makesStraightOpenFour(cells: string[], size: number, idx: number, e: number, dx: number, dy: number, ch: string): boolean {
  cells[e] = ch
  const line = contiguousLine(cells, size, e, dx, dy, ch)
  let ok = false
  if (line.length === 4 && line.includes(idx)) {
    const first = line[0]
    const last = line[line.length - 1]
    const lx = (first % size) - dx
    const ly = Math.floor(first / size) - dy
    const rx = (last % size) + dx
    const ry = Math.floor(last / size) + dy
    if (inBounds(lx, ly, size) && inBounds(rx, ry, size)) {
      const lIdx = ly * size + lx
      const rIdx = ry * size + rx
      if (cells[lIdx] === '.' && cells[rIdx] === '.') {
        // 兩端外側不可再接同色子，否則成五時會變成六連（長連）
        const llx = lx - dx
        const lly = ly - dy
        const rrx = rx + dx
        const rry = ry + dy
        const leftSafe = !inBounds(llx, lly, size) || cells[lly * size + llx] !== ch
        const rightSafe = !inBounds(rrx, rry, size) || cells[rry * size + rrx] !== ch
        ok = leftSafe && rightSafe
      }
    }
  }
  cells[e] = '.'
  return ok
}

function checkForbiddenCells(cells: string[], size: number, idx: number, ch: string, depth: number): ForbiddenKind | null {
  if (cells[idx] !== '.') return null
  cells[idx] = ch

  // 1. 連珠規則：恰好五連立即獲勝，優先於一切禁手。
  let hasOverline = false
  for (const [dx, dy] of GOMOKU_AXES) {
    const len = contiguousLine(cells, size, idx, dx, dy, ch).length
    if (len === 5) {
      cells[idx] = '.'
      return null
    }
    if (len >= 6) hasOverline = true
  }
  if (hasOverline) {
    cells[idx] = '.'
    return 'overline'
  }

  // 2. 四四禁手
  let fours = 0
  for (const [dx, dy] of GOMOKU_AXES) {
    fours += countAxisFours(cells, size, idx, dx, dy, ch)
    if (fours >= 2) {
      cells[idx] = '.'
      return 'four-four'
    }
  }

  // 3. 活三三三禁手（活三必須存在至少一個合法非禁手的成活四點）
  let openThrees = 0
  const x0 = idx % size
  const y0 = Math.floor(idx / size)
  for (const [dx, dy] of GOMOKU_AXES) {
    let axisHasOpenThree = false
    for (let d = -4; d <= 4; d++) {
      if (d === 0) continue
      const x = x0 + dx * d
      const y = y0 + dy * d
      if (!inBounds(x, y, size)) continue
      const e = y * size + x
      if (cells[e] !== '.') continue
      if (makesStraightOpenFour(cells, size, idx, e, dx, dy, ch)) {
        // 該推進點本身不可為黑棋禁手（假活三不計）
        if (depth >= 4 || checkForbiddenCells(cells, size, e, ch, depth + 1) === null) {
          axisHasOpenThree = true
          break
        }
      }
    }
    if (axisHasOpenThree) {
      openThrees++
      if (openThrees >= 2) {
        cells[idx] = '.'
        return 'three-three'
      }
    }
  }

  cells[idx] = '.'
  return null
}

/** 檢查黑棋落於 idx 是否觸犯連珠禁手。合法回傳 null，否則回傳禁手類型。 */
export function checkForbidden(board: string, size: number, idx: number, blackChar: string): ForbiddenKind | null {
  if (idx < 0 || idx >= board.length || board[idx] !== '.') return null
  return checkForbiddenCells([...board], size, idx, blackChar, 0)
}

/** 掃描整個棋盤，回傳所有黑棋禁手格及類型。 */
export function getForbiddenMap(board: string, size: number, blackChar: string): Map<number, ForbiddenKind> {
  const out = new Map<number, ForbiddenKind>()
  const cells = [...board]
  // 只掃描現有棋子周圍兩格範圍以提升效能
  const candidates = new Set<number>()
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] !== blackChar) continue
    const x0 = i % size
    const y0 = Math.floor(i / size)
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = x0 + dx
        const y = y0 + dy
        if (inBounds(x, y, size)) {
          const n = y * size + x
          if (cells[n] === '.') candidates.add(n)
        }
      }
    }
  }
  for (const idx of candidates) {
    const kind = checkForbiddenCells(cells, size, idx, blackChar, 0)
    if (kind) out.set(idx, kind)
  }
  return out
}

export interface GomokuThreat {
  idx: number
  level: 'four' | 'open3'
  side: 'a' | 'b'
}

/**
 * 分析當前盤面威脅點：
 * - 'four' 模式（標準）：只標示立即成五的必勝四連落點。
 * - 'both' 模式（輕鬆）：額外標示可成活四／活三的關鍵威脅落點。
 */
export function analyzeGomokuThreats(board: string, size: number, mode: 'both' | 'four' | 'none'): GomokuThreat[] {
  if (mode === 'none') return []
  const cells = [...board]
  const candidates = new Set<number>()
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] === '.') continue
    const x0 = i % size
    const y0 = Math.floor(i / size)
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = x0 + dx
        const y = y0 + dy
        if (inBounds(x, y, size)) {
          const n = y * size + x
          if (cells[n] === '.') candidates.add(n)
        }
      }
    }
  }

  const found = new Map<number, GomokuThreat>()
  const put = (t: GomokuThreat) => {
    const prev = found.get(t.idx)
    if (!prev || (prev.level === 'open3' && t.level === 'four')) found.set(t.idx, t)
  }

  for (const idx of candidates) {
    for (const side of ['a', 'b'] as const) {
      cells[idx] = side
      let winsNow = false
      let makesOpenFour = false
      for (const [dx, dy] of GOMOKU_AXES) {
        const line = contiguousLine(cells, size, idx, dx, dy, side)
        if (line.length >= 5) {
          winsNow = true
          break
        }
        if (mode === 'both' && line.length === 4) {
          const first = line[0]
          const last = line[line.length - 1]
          const lx = (first % size) - dx
          const ly = Math.floor(first / size) - dy
          const rx = (last % size) + dx
          const ry = Math.floor(last / size) + dy
          if (inBounds(lx, ly, size) && inBounds(rx, ry, size) && cells[ly * size + lx] === '.' && cells[ry * size + rx] === '.') {
            makesOpenFour = true
          }
        }
      }
      cells[idx] = '.'
      if (winsNow) put({ idx, level: 'four', side })
      else if (makesOpenFour) put({ idx, level: 'open3', side })
    }
  }
  return [...found.values()]
}
