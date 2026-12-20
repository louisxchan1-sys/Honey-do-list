import { useEffect, useRef, useState, type ReactNode } from 'react'

const REVEAL = 84 // 刪除掣闊度（px）

/** 向左滑露出「刪除」掣；滑返右或者撳其他地方就收埋。觸控同滑鼠都用 pointer events。 */
export function SwipeRow({ open, onOpenChange, onDelete, children }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDelete: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLLIElement>(null)
  const drag = useRef<{ x: number; y: number; base: number; moved: boolean } | null>(null)
  const [dx, setDx] = useState<number | null>(null)
  const suppressClick = useRef(false)

  // 打開咗嘅時候，撳呢行以外任何地方就收埋
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onOpenChange(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open, onOpenChange])

  const offset = dx ?? (open ? -REVEAL : 0)

  return (
    <li ref={ref} className="swipe-row">
      {offset < 0 && <button className="swipe-delete" onClick={onDelete}>刪除</button>}
      <div
        className={`swipe-front ${dx === null ? 'settle' : ''}`}
        style={{ transform: `translateX(${offset}px)` }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return
          suppressClick.current = false // 觸控拖完未必有 click，唔好留到下一下
          drag.current = { x: e.clientX, y: e.clientY, base: open ? -REVEAL : 0, moved: false }
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          const mx = e.clientX - d.x
          if (!d.moved) {
            if (Math.abs(mx) < 8) return
            if (Math.abs(e.clientY - d.y) > Math.abs(mx)) { drag.current = null; return } // 直向：交返俾捲動
            d.moved = true
            e.currentTarget.setPointerCapture(e.pointerId)
          }
          setDx(Math.max(-REVEAL * 1.3, Math.min(0, d.base + mx)))
        }}
        onPointerUp={() => {
          const d = drag.current
          drag.current = null
          if (!d?.moved) return
          suppressClick.current = true
          onOpenChange((dx ?? d.base) < -REVEAL / 2)
          setDx(null)
        }}
        onPointerCancel={() => { drag.current = null; setDx(null) }}
        onClickCapture={(e) => {
          // 拖完唔當撳；打開咗時撳前面就淨係收埋
          if (suppressClick.current || open) { e.stopPropagation(); e.preventDefault(); if (!suppressClick.current) onOpenChange(false) }
          suppressClick.current = false
        }}
      >
        {children}
      </div>
    </li>
  )
}
