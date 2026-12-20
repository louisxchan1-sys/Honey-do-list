// 你畫我猜 2.0 Canvas2D 統一渲染器：鉛筆、半透明圓頭麥克筆、確定性噴霧、橡皮擦、油漆桶 Flood Fill 與縮圖輸出。
import {
  CANVAS_SIZE, DRAW_PALETTE, DRAW_WIDTHS, decodeStrokePoints, floodFillImageData, sprayDots,
  type DrawOp,
} from './draw'

export const PAPER_BG_BY_THEME: Record<string, string> = {
  warmWood: '#fdf8ef',
  ricePaper: '#f7f4e8',
  atelierNight: '#f5f1e6',
}

export function paperBgFor(theme?: string): string {
  return (theme && PAPER_BG_BY_THEME[theme]) || '#fdf8ef'
}

/** 依時間截點 untilMs 渲染指令列表，同時支援作畫、即時同步與高速筆觸回放。 */
export function renderDrawOps(
  ctx: CanvasRenderingContext2D,
  ops: readonly DrawOp[],
  untilMs = Infinity,
  paperBg = '#fdf8ef',
) {
  ctx.save()
  ctx.globalAlpha = 1
  ctx.fillStyle = paperBg
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)

  for (let opIdx = 0; opIdx < ops.length; opIdx++) {
    const op = ops[opIdx]
    if (op.t === 'x') {
      if (op.ms > untilMs) continue
      ctx.globalAlpha = 1
      ctx.fillStyle = paperBg
      ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      continue
    }

    if (op.t === 'f') {
      if (op.ms > untilMs) continue
      const color = DRAW_PALETTE[op.c] ?? DRAW_PALETTE[0]
      const img = ctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      const changed = floodFillImageData(img.data, CANVAS_SIZE, CANVAS_SIZE, op.x, op.y, color)
      if (changed > 0) ctx.putImageData(img, 0, 0)
      continue
    }

    const pts = decodeStrokePoints(op.d).filter((p) => p[2] <= untilMs)
    if (!pts.length) continue
    const width = DRAW_WIDTHS[op.w] ?? DRAW_WIDTHS[1]
    const color = DRAW_PALETTE[op.c] ?? DRAW_PALETTE[0]

    if (op.t === 's') {
      ctx.fillStyle = color
      ctx.globalAlpha = 0.52
      const radius = width * 0.95
      for (let i = 0; i < pts.length; i++) {
        const [x, y] = pts[i]
        const dots = sprayDots(opIdx, i, radius)
        for (const dot of dots) {
          ctx.beginPath()
          ctx.arc(x + dot.dx, y + dot.dy, dot.r, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      continue
    }

    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    if (op.t === 'e') {
      ctx.globalAlpha = 1
      ctx.strokeStyle = paperBg
      ctx.lineWidth = width * 1.65
    } else if (op.t === 'm') {
      ctx.globalAlpha = 0.42
      ctx.strokeStyle = color
      ctx.lineWidth = width * 1.5
    } else {
      ctx.globalAlpha = 0.96
      ctx.strokeStyle = color
      ctx.lineWidth = width
    }

    ctx.beginPath()
    pts.forEach(([x, y], i) => {
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    if (pts.length === 1) ctx.lineTo(pts[0][0] + 0.1, pts[0][1])
    ctx.stroke()
  }

  ctx.restore()
}

/** 離屏產生精簡壓縮縮圖（180×180 WebP/PNG data URL），供雙人畫廊秒速載入。 */
export function createArtworkThumbnail(ops: readonly DrawOp[], paperBg = '#fdf8ef', thumbSize = 180): string {
  const full = document.createElement('canvas')
  full.width = CANVAS_SIZE
  full.height = CANVAS_SIZE
  const fctx = full.getContext('2d')
  if (!fctx) return ''
  renderDrawOps(fctx, ops, Infinity, paperBg)

  const mini = document.createElement('canvas')
  mini.width = thumbSize
  mini.height = thumbSize
  const mctx = mini.getContext('2d')
  if (!mctx) return ''
  mctx.drawImage(full, 0, 0, thumbSize, thumbSize)

  const webp = mini.toDataURL('image/webp', 0.78)
  if (webp.startsWith('data:image/webp')) return webp
  return mini.toDataURL('image/png')
}
