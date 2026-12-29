import { useState } from 'react'
import { setTogether } from '../lib/data'
import { todayISO } from '../lib/dates'
import { shrinkPhoto, togetherStats } from '../lib/together'
import { fire } from '../lib/toast'
import { useEscape } from '../lib/useEscape'
import type { Household } from '../lib/types'

/** 「我們已經在一起 N 天」卡片。首頁使用精簡單行膠囊（compact），我們頁顯示完整拍立得大卡。 */
export function TogetherCard({ household, compact = false }: { household: Household; compact?: boolean }) {
  const [editing, setEditing] = useState(false)
  const t = household.together
  const start = t?.startDate

  return (
    <>
      {compact ? (
        <CompactStrip startDate={start ?? null} photo={t?.photo ?? null} onClick={() => setEditing(true)} />
      ) : start ? (
        <Card startDate={start} photo={t?.photo ?? null} onClick={() => setEditing(true)} />
      ) : (
        <button className="together together-empty" onClick={() => setEditing(true)}>
          <span className="together-polaroid"><span className="together-photo blank">♥</span></span>
          <span className="together-text">
            <span className="together-num small-num">我們在一起多久了？</span>
            <small>按此設定在一起的第一日與合照</small>
          </span>
        </button>
      )}
      {editing && <TogetherSheet household={household} onClose={() => setEditing(false)} />}
    </>
  )
}

function CompactStrip({ startDate, photo, onClick }: { startDate: string | null; photo: string | null; onClick: () => void }) {
  if (!startDate) {
    return (
      <button className="together-compact empty-strip tap" onClick={onClick}>
        <span className="tc-heart" aria-hidden="true">♥</span>
        <span>設定我們的紀念日與合照</span>
        <span className="tc-arrow">›</span>
      </button>
    )
  }
  const s = togetherStats(startDate)
  const milestone = s.daysToAnniv === 0
    ? `🎂 今日 ${s.years} 週年！`
    : s.daysTo100 === 0
      ? `🎉 今日第 ${s.next100} 日！`
      : s.daysTo100 <= s.daysToAnniv
        ? `💯 ${s.next100} 日・餘 ${s.daysTo100} 日`
        : `🎂 ${s.years} 週年・餘 ${s.daysToAnniv} 日`
  return (
    <button className="together-compact tap" onClick={onClick}>
      {photo
        ? <span className="tc-avatar" style={{ backgroundImage: `url("${photo}")` }} aria-hidden="true" />
        : <span className="tc-heart" aria-hidden="true">♥</span>}
      <span className="tc-days">在一起 <b>{s.days.toLocaleString()}</b> 天</span>
      <span className="tc-milestone">{milestone}</span>
    </button>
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
          <span>{s.daysTo100 === 0 ? `🎉 今日第 ${s.next100} 日！` : `💯 ${s.next100} 日 · 尚餘 ${s.daysTo100} 日`}</span>
          <span>{s.daysToAnniv === 0 ? `🎂 今日 ${s.years} 週年！` : `🎂 ${s.years} 週年 · 尚餘 ${s.daysToAnniv} 日`}</span>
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

  useEscape(onClose)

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
    fire(setTogether(household.id, { startDate: startDate || null, photo }), '未能儲存紀念日設定，請稍後再試。')
    onClose()
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="我們的日子" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <h2>我們的日子</h2>

        <label className="label" htmlFor="together-start-date">在一起的第一日（當日算第 1 天）</label>
        <input id="together-start-date" className="field" type="date" value={startDate} max={todayISO()} onChange={(e) => setStartDate(e.target.value)} />

        <label className="label">合照</label>
        <div className="together-edit">
          <span className="together-polaroid">
            {photo ? <span className="together-photo" style={{ backgroundImage: `url("${photo}")` }} /> : <span className="together-photo blank">♥</span>}
          </span>
          <div className="stack">
            <label className="btn ghost together-file">
              {busy ? '處理中…' : photo ? '更換合照' : '選擇合照'}
              <input type="file" accept="image/*" hidden onChange={pick} disabled={busy} />
            </label>
            {photo && <button type="button" className="btn ghost" onClick={() => setPhoto(null)}>移除合照</button>}
          </div>
        </div>
        {error && <p className="error">{error}</p>}
        <p className="muted small">相片會裁成正方形並即時同步至兩部手機。</p>

        <div className="sheet-actions">
          <button type="button" className="btn ghost" onClick={onClose}>取消</button>
          <button type="button" className="btn primary" disabled={busy} onClick={save}>儲存</button>
        </div>
      </div>
    </div>
  )
}
