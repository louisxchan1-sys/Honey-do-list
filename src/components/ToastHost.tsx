import { applySwUpdate, dismissSwUpdate, useSwUpdate } from '../lib/swUpdate'
import { dismissToast, useToasts } from '../lib/toast'

/** 全站浮動 Toast 容器與非強制式新版更新橫幅。 */
export function ToastHost() {
  const toasts = useToasts()
  const swReady = useSwUpdate()

  if (!swReady && toasts.length === 0) return null

  return (
    <div className="toast-stack" aria-live="polite">
      {swReady && (
        <div className="toast-item toast-info" role="status">
          <span>有新版本可用，可於完成目前操作後更新。</span>
          <div className="toast-actions">
            <button type="button" className="toast-act" onClick={applySwUpdate}>立即更新</button>
            <button type="button" className="toast-x" onClick={dismissSwUpdate} aria-label="稍後更新">✕</button>
          </div>
        </div>
      )}
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`toast-item toast-${t.tone}`}
          role={t.tone === 'error' ? 'alert' : 'status'}
        >
          <span>{t.text}</span>
          <div className="toast-actions">
            {t.actionLabel && t.onAction && (
              <button
                type="button"
                className="toast-act"
                onClick={() => { t.onAction?.(); dismissToast(t.id) }}
              >
                {t.actionLabel}
              </button>
            )}
            <button
              type="button"
              className="toast-x"
              onClick={() => dismissToast(t.id)}
              aria-label="關閉提示"
            >
              ✕
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}
