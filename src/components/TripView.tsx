import { useEffect, useRef, useState } from 'react'
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { dateLabel } from '../lib/calendar'
import { todayISO } from '../lib/dates'
import { isStale, navUrl, reorder, tripDates } from '../lib/itinerary'
import { hasMapsKey, loadMaps, refreshStop, stopFrom, type GMaps } from '../lib/maps'
import { setDayStops } from '../lib/trips'
import type { Stop, Trip } from '../lib/types'

const fire = (p: Promise<unknown>) => p.catch((e) => console.error(e))

interface Props { hid: string; trip: Trip; onBack: () => void; onEdit: () => void }

export function TripView({ hid, trip, onBack, onEdit }: Props) {
  const dates = tripDates(trip.startDate, trip.endDate)
  const today = todayISO()
  const [day, setDay] = useState(() => (dates.includes(today) ? today : dates[0]))
  const [adding, setAdding] = useState(false)
  const date = dates.includes(day) ? day : dates[0]
  const stops = trip.days[date] ?? []
  const save = (next: Stop[]) => fire(setDayStops(hid, trip.id, date, next))

  useStaleRefresh(hid, trip)

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  function onDragEnd({ active, over }: DragEndEvent) {
    if (over && active.id !== over.id) save(reorder(stops, String(active.id), String(over.id)))
  }

  const url = navUrl(stops)

  return (
    <>
      <header className="topbar">
        <div className="title-row">
          <button className="icon-btn" onClick={onBack} aria-label="返回">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
          </button>
          <h1>{trip.name}</h1>
        </div>
        <button className="icon-btn" onClick={onEdit} aria-label="修改行程">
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
        {stops.length > 0 && hasMapsKey && <DayMap stops={stops} />}

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={stops.map((s) => s.id)} strategy={verticalListSortingStrategy}>
            <ol className="stops">
              {stops.map((s, i) => (
                <StopRow key={s.id} stop={s} n={i + 1}
                  onTime={(time) => save(stops.map((x) => (x.id === s.id ? { ...x, time } : x)))}
                  onDelete={() => save(stops.filter((x) => x.id !== s.id))} />
              ))}
            </ol>
          </SortableContext>
        </DndContext>

        <div className="sheet-actions">
          <button className="btn ghost" onClick={() => setAdding(true)}>＋ 加地點</button>
          {url && <a className="btn primary" href={url} target="_blank" rel="noreferrer">開 Google Maps 導航</a>}
        </div>
      </main>

      {adding && (
        <AddPlaceSheet onClose={() => setAdding(false)}
          onAdd={(s) => { save([...stops, { id: crypto.randomUUID(), ...s }]); setAdding(false) }} />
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

/** 打開行程時，用 placeId 刷新超過 30 日嘅名同座標（Places 條款只准長存 placeId）。 */
function useStaleRefresh(hid: string, trip: Trip) {
  const latest = useRef(trip)
  useEffect(() => { latest.current = trip })
  useEffect(() => {
    if (!hasMapsKey) return
    let cancelled = false
    ;(async () => {
      for (const [date, list] of Object.entries(latest.current.days)) {
        const stale = list.filter((s) => isStale(s.cachedAt))
        if (!stale.length) continue
        const fresh = new Map<string, Stop>()
        // 個別地點刷新失敗（例如 Google 已刪咗）就保留舊快取，下次再試。
        for (const s of stale) fresh.set(s.id, await refreshStop(s).catch(() => s))
        if (![...fresh.values()].some((f, i) => f !== stale[i])) continue
        if (cancelled) return
        // 用最新嗰日（期間對方可能改過），只換返刷新咗嘅點。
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
  const [error, setError] = useState(hasMapsKey ? '' : '未設定 Google 地圖金鑰，暫時未能加地點。')
  const add = useRef(onAdd)
  useEffect(() => { add.current = onAdd })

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
          setError((e as Error).message)
        }
      })
      box.current.append(ac)
      ac.focus?.()
    })().catch((e) => setError((e as Error).message))
    return () => { cancelled = true; ac?.remove() }
  }, [])

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet place-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <h2>加地點</h2>
        <div ref={box} className="place-search" />
        {error && <p className="error">{error}</p>}
        <div className="sheet-actions">
          <button type="button" className="btn ghost" onClick={onClose}>取消</button>
        </div>
      </div>
    </div>
  )
}
