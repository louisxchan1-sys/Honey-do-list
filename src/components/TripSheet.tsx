import { useState, type FormEvent } from 'react'
import { todayISO } from '../lib/dates'
import { MAX_TRIP_DAYS, tripDates } from '../lib/itinerary'
import { useEscape } from '../lib/useEscape'
import type { Trip, TripInput } from '../lib/types'

interface Props {
  trip: Trip | null
  onSave: (input: TripInput) => void
  onDelete?: () => void
  onClose: () => void
}

export function TripSheet({ trip, onSave, onDelete, onClose }: Props) {
  const [name, setName] = useState(trip?.name ?? '')
  const [startDate, setStartDate] = useState(trip?.startDate ?? todayISO())
  const [endDate, setEndDate] = useState(trip?.endDate ?? todayISO())
  const [confirming, setConfirming] = useState(false)

  useEscape(onClose)

  const days = tripDates(startDate, endDate)
  const rangeBad = startDate > endDate || days.length === 0
  const dropped = trip ? Object.keys(trip.days).filter((d) => !days.includes(d) && trip.days[d].length) : []
  const canSave = name.trim() !== '' && !rangeBad

  function submit(e: FormEvent) {
    e.preventDefault()
    if (canSave) onSave({ name: name.trim(), startDate, endDate })
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form className="sheet" role="dialog" aria-modal="true" aria-label={trip ? '修改行程' : '新增行程'} onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="sheet-handle" />
        <h2>{trip ? '修改行程' : '新增行程'}</h2>

        <input className="field big" placeholder="行程名稱，例如 東京五日" value={name}
          autoFocus={!trip} onChange={(e) => setName(e.target.value)} maxLength={60} />

        <label className="label">開始</label>
        <input className="field" type="date" value={startDate}
          onChange={(e) => { setStartDate(e.target.value); if (e.target.value > endDate) setEndDate(e.target.value) }} />
        <label className="label">結束</label>
        <input className="field" type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
        {rangeBad && <p className="error">結束日不可早於開始日，最多 {MAX_TRIP_DAYS} 日。</p>}
        {dropped.length > 0 && <p className="error">{dropped.length} 日的地點會被刪除。</p>}

        {confirming ? (
          <div className="confirm">
            <p>刪除這個行程？</p>
            <div className="sheet-actions">
              <button type="button" className="btn ghost" onClick={() => setConfirming(false)}>取消</button>
              <button type="button" className="btn danger" onClick={onDelete}>確認刪除</button>
            </div>
          </div>
        ) : (
          <div className="sheet-actions">
            {onDelete && <button type="button" className="btn danger" onClick={() => setConfirming(true)}>刪除</button>}
            <button type="button" className="btn ghost" onClick={onClose}>取消</button>
            <button className="btn primary" disabled={!canSave}>{trip ? '儲存' : '加入'}</button>
          </div>
        )}
      </form>
    </div>
  )
}
