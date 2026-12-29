import { useEffect, useState } from 'react'
import { connectGoogle, disconnectGoogle, getGoogleSettings, selectCalendars, type GoogleSettings } from '../lib/gcal'

/** 設定內的「Google 日曆」：連接、勾選日曆、中斷連接。 */
export function CalendarSetting() {
  const [s, setS] = useState<GoogleSettings | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

  useEffect(() => {
    let live = true
    getGoogleSettings()
      .then((res) => { if (live) { setS(res); setError('') } })
      .catch(() => { if (live) setError('暫時未能讀取 Google 日曆設定') })
      .finally(() => { if (live) setBusy(false) })
    return () => { live = false }
  }, [reloadTick])

  function retryLoad() {
    setError('')
    setBusy(true)
    setReloadTick((n) => n + 1)
  }

  async function run(fn: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      console.error(e)
      setError('操作未能完成，請稍後再試。')
    } finally {
      setBusy(false)
    }
  }

  async function toggle(id: string) {
    if (!s?.calendars) return
    const prev = s.calendars
    const calendars = prev.map((c) => (c.id === id ? { ...c, selected: !c.selected } : c))
    setS({ ...s, calendars })
    setBusy(true)
    setError('')
    try {
      await selectCalendars(calendars.filter((c) => c.selected).map((c) => c.id))
    } catch (e) {
      console.error(e)
      setS({ ...s, calendars: prev })
      setError('未能儲存日曆選擇，已還原設定。')
    } finally {
      setBusy(false)
    }
  }

  const noneSelected = Boolean(s?.calendars?.length && s.calendars.every((c) => !c.selected))

  return (
    <>
      <label className="label">Google 日曆</label>
      {!s ? (
        <div className="row" style={{ alignItems: 'center' }}>
          <p className={error ? 'error small' : 'muted small'} style={{ flex: 1, margin: 0, textAlign: 'left' }}>
            {error || '讀取中…'}
          </p>
          {error && <button type="button" className="btn ghost" disabled={busy} onClick={retryLoad}>重試</button>}
        </div>
      ) : s.status === 'none' ? (
        <div className="row">
          <p className="muted small" style={{ flex: 1, margin: 0 }}>連接後，行事曆會唯讀顯示你的 Google 日曆（不會修改原日曆）。</p>
          <button className="btn primary" disabled={busy} onClick={() => run(connectGoogle)}>連接</button>
        </div>
      ) : (
        <>
          <div className="row">
            <p className="small" style={{ flex: 1, margin: 0 }}>
              {s.status === 'reauth' ? <span className="error">需要重新連接</span> : '已連接'} <span className="muted">{s.email}</span>
            </p>
            {s.status === 'reauth' && <button className="btn primary" disabled={busy} onClick={() => run(connectGoogle)}>重新連接</button>}
            <button className="btn ghost" disabled={busy}
              onClick={() => run(async () => { await disconnectGoogle(); setS({ status: 'none' }) })}>中斷連接</button>
          </div>
          {s.calendars && (
            <ul className="cal-picks">
              {s.calendars.map((c) => (
                <li key={c.id}>
                  <label>
                    <input type="checkbox" checked={c.selected} disabled={busy} onChange={() => toggle(c.id)} />
                    {c.name}{c.primary && <span className="muted small">（主日曆）</span>}
                  </label>
                </li>
              ))}
            </ul>
          )}
          {noneSelected && <p className="muted small">目前未勾選任何日曆，行事曆頁將只顯示任務。</p>}
        </>
      )}
      {s && error && <p className="error small">{error}</p>}
    </>
  )
}
