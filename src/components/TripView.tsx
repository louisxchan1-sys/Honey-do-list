import { useEffect, useRef, useState, type FormEvent } from 'react'
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { dateLabel } from '../lib/calendar'
import { todayISO } from '../lib/dates'
import { isStale, navUrl, reorder, tripDates } from '../lib/itinerary'
import { hasMapsKey, loadMaps, refreshStop, stopFrom, type GMaps } from '../lib/maps'
import { fire, showToast } from '../lib/toast'
import { setDayStops } from '../lib/trips'
import { useEscape } from '../lib/useEscape'
import type { Stop, Trip } from '../lib/types'

interface Props { hid: string; trip: Trip; onBack: () => void; onEdit: () => void }

function safeStopId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `stop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`
}

export function TripView({ hid, trip, onBack, onEdit }: Props) {
  const dates = tripDates(trip.startDate, trip.endDate)
  const today = todayISO()
  const [day, setDay] = useState(() => (dates.includes(today) ? today : dates[0]))
  const [adding, setAdding] = useState(false)
  const date = dates.includes(day) ? day : dates[0]
  const stops = trip.days[date] ?? []
  const save = (next: Stop[]) => fire(setDayStops(hid, trip.id, date, next), '未能儲存地點排序或修改。')

  useStaleRefresh(hid, trip)

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  function onDragEnd({ active, over }: DragEndEvent) {
    if (over && active.id !== over.id) save(reorder(stops, String(active.id), String(over.id)))
  }

  function removeStop(target: Stop) {
    const prev = stops
    save(stops.filter((x) => x.id !== target.id))
    showToast(`已移除「${target.name}」`, {
      tone: 'info',
      actionLabel: '復原',
      onAction: () => save(prev),
    })
  }

  const mappedStops = stops.filter((s) => Boolean(s.placeId) || s.lat !== 0 || s.lng !== 0)
  const url = navUrl(stops)

  return (
    <>
      <header className="topbar">
        <div className="title-row">
          <button className="link tap" onClick={onBack} aria-label="返回行程列表">‹ 行程</button>
          <h1>{trip.name}</h1>
        </div>
        <button className="icon-btn tap" onClick={onEdit} aria-label="修改行程">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z" /></svg>
        </button>
      </header>

      <div className="chips filter">
        {dates.map((d, i) => (
          <button key={d} className={`chip ${d === date ? 'on' : ''}`} onClick={() => setDay(d)}>
            第{i + 1}日 · {dateLabel(d)}
          </button>
        ))}
      </div>

      <main className="list">
        {mappedStops.length > 0 && hasMapsKey && <DayMap stops={mappedStops} />}

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={stops.map((s) => s.id)} strategy={verticalListSortingStrategy}>
            <ol className="stops">
              {stops.map((s, i) => (
                <StopRow key={s.id} stop={s} n={i + 1}
                  onTime={(time) => save(stops.map((x) => (x.id === s.id ? { ...x, time } : x)))}
                  onDelete={() => removeStop(s)} />
              ))}
            </ol>
          </SortableContext>
        </DndContext>

        {stops.length === 0 && <p className="muted small center">這日尚未安排地點，按下方加入。</p>}

        <div className="sheet-actions">
          <button className="btn ghost" onClick={() => setAdding(true)}>＋ 加入地點</button>
          {url && <a className="btn primary" href={url} target="_blank" rel="noreferrer" aria-label="開啟 Google Maps 導航">地圖導航</a>}
        </div>
      </main>

      {adding && (
        <AddPlaceSheet onClose={() => setAdding(false)}
          onAdd={(s) => { save([...stops, { id: safeStopId(), ...s }]); setAdding(false) }} />
      )}
    </>
  )
}

function StopRow({ stop, n, onTime, onDelete }: { stop: Stop; n: number; onTime: (t: string) => void; onDelete: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: stop.id })
  return (
    <li ref={setNodeRef} className={`task stop ${isDragging ? 'dragging' : ''}`}
      style={{ transform: CSS.Transform.toString(transform), transition }}>
      <button ref={setActivatorNodeRef} className="stop-handle" aria-label={`拖拉排序：${stop.name}`} {...attributes} {...listeners}>⠿</button>
      <span className="stop-n">{n}</span>
      <span className="task-body">
        <span className="task-title">{stop.name}</span>
        <input className="field stop-time" type="time" value={stop.time ?? ''} aria-label="時間"
          onChange={(e) => onTime(e.target.value)} />
      </span>
      <button className="icon-btn" onClick={onDelete} aria-label={`刪除 ${stop.name}`}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </li>
  )
}

/** 打開行程時，用 placeId 刷新超過 30 日的名與座標（Places 條款只准長存 placeId）。 */
function useStaleRefresh(hid: string, trip: Trip) {
  const latest = useRef(trip)
  useEffect(() => { latest.current = trip })
  useEffect(() => {
    if (!hasMapsKey) return
    let cancelled = false
    ;(async () => {
      for (const [date, list] of Object.entries(latest.current.days)) {
        const stale = list.filter((s) => Boolean(s.placeId) && isStale(s.cachedAt))
        if (!stale.length) continue
        const fresh = new Map<string, Stop>()
        for (const s of stale) fresh.set(s.id, await refreshStop(s).catch(() => s))
        if (![...fresh.values()].some((f, i) => f !== stale[i])) continue
        if (cancelled) return
        const now = latest.current.days[date] ?? []
        await setDayStops(hid, trip.id, date, now.map((s) => fresh.get(s.id) ?? s))
      }
    })().catch((e) => console.error('place refresh', e))
    return () => { cancelled = true }
  }, [hid, trip.id])
}

function DayMap({ stops }: { stops: Stop[] }) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<{ g: GMaps; map: GMaps; drawn: GMaps[] } | null>(null)
  const [error, setError] = useState('')
  const key = stops.map((s) => `${s.lat},${s.lng}`).join(';')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const g = await loadMaps()
      const [{ Map: GMap }, { Marker }] = await Promise.all([g.importLibrary('maps'), g.importLibrary('marker')])
      if (cancelled || !el.current) return
      map.current ??= { g, map: new GMap(el.current, { disableDefaultUI: true, zoomControl: true, gestureHandling: 'cooperative' }), drawn: [] }
      const m = map.current
      m.drawn.forEach((o) => o.setMap(null))
      const path = key.split(';').map((p) => { const [lat, lng] = p.split(',').map(Number); return { lat, lng } })
      m.drawn = path.map((position, i) => new Marker({ map: m.map, position, label: String(i + 1) }))
      if (path.length > 1) {
        m.drawn.push(new g.Polyline({ map: m.map, path, strokeColor: '#e2725b', strokeWeight: 3 }))
        const b = new g.LatLngBounds()
        path.forEach((p) => b.extend(p))
        m.map.fitBounds(b, 40)
      } else {
        m.map.setCenter(path[0])
        m.map.setZoom(15)
      }
    })().catch((e) => setError((e as Error).message))
    return () => { cancelled = true }
  }, [key])

  return error ? <p className="error">{error}</p> : <div ref={el} className="day-map" />
}

function AddPlaceSheet({ onAdd, onClose }: { onAdd: (s: Omit<Stop, 'id'>) => void; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [manualName, setManualName] = useState('')
  const [mapsError, setMapsError] = useState('')
  const add = useRef(onAdd)
  useEffect(() => { add.current = onAdd })

  useEscape(onClose)

  useEffect(() => {
    if (!hasMapsKey) return
    let ac: GMaps = null
    let cancelled = false
    ;(async () => {
      const { PlaceAutocompleteElement } = await (await loadMaps()).importLibrary('places')
      if (cancelled || !box.current) return
      ac = new PlaceAutocompleteElement({})
      ac.addEventListener('gmp-select', async ({ placePrediction }: GMaps) => {
        try {
          const place = placePrediction.toPlace()
          await place.fetchFields({ fields: ['displayName', 'location'] })
          add.current(stopFrom(place))
        } catch (e) {
          setMapsError((e as Error).message)
        }
      })
      box.current.append(ac)
      ac.focus?.()
    })().catch((e) => setMapsError((e as Error).message))
    return () => { cancelled = true; ac?.remove() }
  }, [])

  function submitManual(e: FormEvent) {
    e.preventDefault()
    const name = manualName.trim()
    if (!name) return
    onAdd({ placeId: '', name, lat: 0, lng: 0, cachedAt: Date.now() })
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form
        className={`sheet${hasMapsKey && !mapsError ? ' place-sheet' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="加入地點"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submitManual}
      >
        <div className="sheet-handle" />
        <h2>加入地點</h2>
        {hasMapsKey && !mapsError && <div ref={box} className="place-search" />}
        {(!hasMapsKey || mapsError) && (
          <>
            <p className="muted small">
              {mapsError ? '地點搜尋暫時未能載入，可改為手動輸入名稱。' : '手動輸入地點名稱，加入後同樣支援 Google Maps 導航。'}
            </p>
            <input
              className="field big"
              placeholder="地點名稱，例如 淺草寺"
              value={manualName}
              maxLength={80}
              autoFocus
              onChange={(e) => setManualName(e.target.value)}
            />
          </>
        )}
        <div className="sheet-actions">
          <button type="button" className="btn ghost" onClick={onClose}>取消</button>
          {(!hasMapsKey || mapsError) && (
            <button type="submit" className="btn primary" disabled={!manualName.trim()}>加入</button>
          )}
        </div>
      </form>
    </div>
  )
}
