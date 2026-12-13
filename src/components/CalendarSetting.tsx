import { useEffect, useState } from 'react'
import { connectGoogle, disconnectGoogle, getGoogleSettings, selectCalendars, type GoogleSettings } from '../lib/gcal'

/** 設定入面嘅「Google 日曆」：連接、揀日曆、中斷連接。 */
export function CalendarSetting() {
  const [s, setS] = useState<GoogleSettings | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    getGoogleSettings().then(setS, () => setError('暫時讀唔到 Google 日曆設定'))
  }, [])

  async function run(fn: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      console.error(e)
      setError('做唔到，請稍後再試。')
    } finally {
      setBusy(false)
    }
  }

  function toggle(id: string) {
    if (!s?.calendars) return
    const calendars = s.calendars.map((c) => (c.id === id ? { ...c, selected: !c.selected } : c))
    setS({ ...s, calendars })
    void run(() => selectCalendars(calendars.filter((c) => c.selected).map((c) => c.id)))
  }

  return (
    <>
      <label className="label">Google 日曆</label>
      {!s ? (
        <p className="muted small">{error || '讀取中…'}</p>
      ) : s.status === 'none' ? (
        <div className="row">
          <p className="muted small" style={{ flex: 1, margin: 0 }}>連接後，行事曆會顯示你嘅 Google 日曆（只會讀取，唔會修改）。</p>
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
        </>
      )}
      {s && error && <p className="error small">{error}</p>}
    </>
  )
}
