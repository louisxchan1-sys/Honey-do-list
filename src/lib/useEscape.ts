import { useEffect } from 'react'

/** 按 Escape 鍵關閉目前最上層彈窗或抽屜。 */
export function useEscape(onClose: (() => void) | undefined, active = true) {
  useEffect(() => {
    if (!active || !onClose) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, active])
}

/**
 * 全站 iOS 行動端鍵盤視口適配（不只聊天室，彈窗輸入表單同樣生效）。
 * 鍵盤升起時以 --vvh / --vvt 鎖定可視視口並暫隱底部導覽列。
 */
export function useVisualViewport() {
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const fit = () => {
      const typing = vv.height < window.innerHeight - 120
      if (typing) {
        document.documentElement.style.setProperty('--vvh', `${vv.height}px`)
        document.documentElement.style.setProperty('--vvt', `${Math.max(0, vv.offsetTop)}px`)
      } else {
        document.documentElement.style.removeProperty('--vvh')
        document.documentElement.style.removeProperty('--vvt')
      }
      document.body.classList.toggle('typing', typing)
      if (typing) window.scrollTo(0, 0)
    }
    fit()
    vv.addEventListener('resize', fit)
    vv.addEventListener('scroll', fit)
    return () => {
      vv.removeEventListener('resize', fit)
      vv.removeEventListener('scroll', fit)
      document.documentElement.style.removeProperty('--vvh')
      document.documentElement.style.removeProperty('--vvt')
      document.body.classList.remove('typing')
    }
  }, [])
}
