import { useState } from 'react'
import { setTogether } from '../lib/data'
import { todayISO } from '../lib/dates'
import { shrinkPhoto, togetherStats } from '../lib/together'
import type { Household } from '../lib/types'

/** 首頁「我們已經在一起 N 天」拍立得卡。未設定時顯示一個邀請設定嘅細卡。 */
export function TogetherCard({ household }: { household: Household }) {
  const [editing, setEditing] = useState(false)
  const t = household.together
  const start = t?.startDate

  return (
    <>
      {start ? (
        <Card startDate={start} photo={t?.photo ?? null} onClick={() => setEditing(true)} />
      ) : (
        <button className="together together-empty" onClick={() => setEditing(true)}>
          <span className="together-polaroid"><span className="together-photo blank">♥</span></span>
          <span className="together-text">
            <span className="together-num small-num">我們在一起幾耐？</span>
            <small>按此設定在一起的第一日同合照</small>
          </span>
        </button>
      )}
      {editing && <TogetherSheet household={household} onClose={() => setEditing(false)} />}
    </>
  )
}

function Card({ startDate, photo, onClick }: { startDate: string; photo: string | null; onClick: () => void }) {
  const s = togetherStats(startDate)
  return (
    <button className="together" onClick={onClick}>
      <span className="together-polaroid">
        {photo ? <span className="together-photo" style={{ backgroundImage: `url("${photo}")` }} /> : <span className="together-photo blank">♥</span>}
      </span>
      <span className="together-text">
        <small>我們已經在一起</small>
        <span className="together-num">{s.days.toLocaleString()} 天</span>
        <span className="together-chips">
          <span>{s.daysTo100 === 0 ? `🎉 今日係第 ${s.next100} 日！` : `💯 ${s.next100} 日 · 仲有 ${s.daysTo100} 日`}</span>
          <span>{s.daysToAnniv === 0 ? `🎂 今日 ${s.years} 週年！` : `🎂 ${s.years} 週年 · 仲有 ${s.daysToAnniv} 日`}</span>
        </span>
      </span>
    </button>
  )
}

function TogetherSheet({ household, onClose }: { household: Household; onClose: () => void }) {
  const [startDate, setStartDate] = useState(household.together?.startDate ?? '')
  const [photo, setPhoto] = useState<string | null>(household.together?.photo ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setBusy(true)
    setError('')
    try {
      setPhoto(await shrinkPhoto(f))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function save() {
    setTogether(household.id, { startDate: startDate || null, photo }).catch((e) => console.error(e))
    onClose()
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <h2>我們的日子</h2>

        <label className="label">在一起的第一日（當日算第 1 天）</label>
        <input className="field" type="date" value={startDate} max={todayISO()} onChange={(e) => setStartDate(e.target.value)} />

        <label className="label">合照</label>
        <div className="together-edit">
          <span className="together-polaroid">
            {photo ? <span className="together-photo" style={{ backgroundImage: `url("${photo}")` }} /> : <span className="together-photo blank">♥</span>}
          </span>
          <div className="stack">
            <label className="btn ghost together-file">
              {busy ? '處理中…' : photo ? '換相' : '揀相'}
              <input type="file" accept="image/*" hidden onChange={pick} disabled={busy} />
            </label>
            {photo && <button className="btn ghost" onClick={() => setPhoto(null)}>移除合照</button>}
          </div>
        </div>
        {error && <p className="error">{error}</p>}
        <p className="muted small">相片會裁成正方形，兩部手機都會見到。</p>

        <div className="sheet-actions">
          <button className="btn ghost" onClick={onClose}>取消</button>
          <button className="btn primary" disabled={busy} onClick={save}>儲存</button>
        </div>
      </div>
    </div>
  )
}
