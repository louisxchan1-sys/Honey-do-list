import { useEffect, useState } from 'react'
import { disablePush, enablePush, getPushState, PushSetupError, sendTestPush, type PushState } from '../lib/push'

const HINT: Record<PushState, string> = {
  unsupported: '這個瀏覽器不支援通知。',
  'needs-home-screen': 'iPhone 須先用 Safari「分享 → 加入主畫面」，再從主畫面開啟才可啟用通知。',
  'not-configured': '通知尚未設定完成（缺少推送金鑰）。',
  denied: '通知已被封鎖，請到手機「設定 → 通知 → Honey-do」重新允許。',
  off: '接收新任務、任務完成、聊天訊息、購物更新、小遊戲邀請及每朝 8 時提醒。',
  on: '這部裝置已開啟通知。',
}

function explain(e: unknown) {
  if (!(e instanceof PushSetupError)) return '開啟失敗，請稍後再試。'
  const code = (e.cause as { code?: string } | undefined)?.code
  switch (e.step) {
    case 'permission':
      return '未能取得通知權限，請再按一次「開啟」。'
    case 'service-worker':
      return '程式尚未準備完成，請完全關閉 App 再重新開啟後重試。'
    case 'subscribe':
      return e.timedOut
        ? '連接推送服務逾時。請改用 Chrome 或主畫面 App 開啟（勿使用通訊軟件內置瀏覽器），並確認網絡正常後重試。'
        : `推送服務拒絕登記${code ? `（${code}）` : ''}，請稍後再試。`
    case 'save':
      return '儲存設定失敗，請檢查網絡後再試。'
  }
}

/** Per-device switch: each phone that should buzz turns it on once. */
export function NotificationSetting({ myUid }: { myUid: string }) {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    getPushState().then(setState)
  }, [])

  async function toggle() {
    setBusy(true)
    setError('')
    try {
      if (state === 'on') setState(await disablePush(myUid))
      else {
        const next = await enablePush(myUid)
        setState(next)
        if (next === 'on') void sendTestPush()
      }
    } catch (e) {
      console.error(e)
      setError(explain(e))
    } finally {
      setBusy(false)
    }
  }

  if (!state) return null
  const canToggle = state === 'on' || state === 'off'

  return (
    <>
      <label className="label">通知</label>
      <div className="row">
        <p className="muted small" style={{ flex: 1, margin: 0 }}>{HINT[state]}</p>
        {canToggle && (
          <button className={`btn ${state === 'on' ? 'ghost' : 'primary'}`} disabled={busy} onClick={toggle}>
            {busy ? '…' : state === 'on' ? '關閉' : '開啟'}
          </button>
        )}
      </div>
      {error && <p className="error small">{error}</p>}
    </>
  )
}
