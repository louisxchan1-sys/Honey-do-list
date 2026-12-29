import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  DATE_CATEGORIES,
  DATE_REGIONS,
  MAX_ADDRESS,
  MAX_CUSTOM_REGION,
  MAX_NAME,
  MAX_NOTE,
  MAX_SOURCE_URL,
  buildMapsSearchFallbackUrl,
  detectSourceLabel,
  inferRegionFromAddress,
  isValidSourceUrl,
  normalizeExternalUrl,
  type DateCategory,
  type DatePlace,
  type DatePlaceInput,
  type DateRegion,
} from '../lib/datePlaces'
import { datePlaceFrom, hasMapsKey, loadMaps, type GMaps } from '../lib/maps'
import { useEscape } from '../lib/useEscape'

export interface MapsAdapter {
  enabled: boolean
  load: () => Promise<GMaps>
}

interface Props {
  place: DatePlace | null
  onSave: (input: DatePlaceInput) => void
  onClose: () => void
  onDelete?: () => void
  /** 可選 Google Maps 載入器（預設使用 VITE_GOOGLE_MAPS_API_KEY 與 loadMaps）。 */
  maps?: MapsAdapter
}

export function DatePlaceSheet({ place, onSave, onClose, onDelete, maps }: Props) {
  const mapsEnabled = maps ? maps.enabled : hasMapsKey
  const loadMapsFn = maps ? maps.load : loadMaps
  const [name, setName] = useState(place?.name ?? '')
  const [category, setCategory] = useState<DateCategory>(place?.category ?? 'food')
  const [region, setRegion] = useState<DateRegion>(place?.region ?? 'hk')
  const [customRegion, setCustomRegion] = useState(place?.customRegion ?? '')
  const [address, setAddress] = useState(place?.address ?? '')
  const [sourceUrl, setSourceUrl] = useState(place?.sourceUrl ?? '')
  const [placeId, setPlaceId] = useState<string | null>(place?.placeId ?? null)
  const [lat, setLat] = useState<number | null>(place?.lat ?? null)
  const [lng, setLng] = useState<number | null>(place?.lng ?? null)
  const [note, setNote] = useState(place?.note ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [mapsError, setMapsError] = useState('')
  const [mapsPicked, setMapsPicked] = useState(false)

  const acBox = useRef<HTMLDivElement>(null)

  useEscape(onClose)

  useEffect(() => {
    if (!mapsEnabled) return
    let ac: GMaps = null
    let cancelled = false
    ;(async () => {
      const { PlaceAutocompleteElement } = await (await loadMapsFn()).importLibrary('places')
      if (cancelled || !acBox.current) return
      ac = new PlaceAutocompleteElement({})
      ac.addEventListener('gmp-select', async ({ placePrediction }: GMaps) => {
        try {
          const p = placePrediction.toPlace()
          await p.fetchFields({ fields: ['displayName', 'formattedAddress', 'location', 'googleMapsURI'] })
          const geo = datePlaceFrom(p)
          const inferred = inferRegionFromAddress(geo.address || geo.name, geo.lat, geo.lng)
          setName(geo.name.slice(0, MAX_NAME))
          setAddress(geo.address.slice(0, MAX_ADDRESS))
          setPlaceId(geo.placeId)
          setLat(geo.lat)
          setLng(geo.lng)
          setRegion(inferred.region)
          if (inferred.customRegion) setCustomRegion(inferred.customRegion.slice(0, MAX_CUSTOM_REGION))
          setSourceUrl((prev) => prev.trim() || geo.sourceUrl.slice(0, MAX_SOURCE_URL))
          setMapsError('')
          setMapsPicked(true)
        } catch (e) {
          setMapsError((e as Error).message || '未能讀取地點資料，請手動輸入。')
        }
      })
      acBox.current.append(ac)
    })().catch(() => {
      if (!cancelled) setMapsError('Google Maps 搜尋暫時無法使用，可手動輸入。')
    })
    return () => {
      cancelled = true
      ac?.remove()
    }
  }, [mapsEnabled, loadMapsFn])

  const urlOk = isValidSourceUrl(sourceUrl)
  const normUrl = sourceUrl.trim() ? normalizeExternalUrl(sourceUrl) : null
  const canSave = name.trim() !== '' && urlOk

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!canSave) return
    onSave({
      name: name.trim(),
      category,
      region,
      customRegion: customRegion.trim(),
      address: address.trim(),
      sourceUrl: normUrl ?? '',
      placeId,
      lat,
      lng,
      note: note.trim(),
    })
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form className="sheet date-sheet" role="dialog" aria-modal="true" aria-label={place ? '修改約會地方' : '新增約會地方'} onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="sheet-handle" />
        <h2>{place ? '修改約會地方' : '新增約會地方'}</h2>

        {mapsEnabled && !mapsError ? (
          <div className="date-maps-box">
            <label className="label">Google Maps 搜尋自動帶入</label>
            <div ref={acBox} className="place-search" />
            {mapsPicked && <p className="date-maps-ok">✓ 已自動帶入名稱、地址及導航座標</p>}
          </div>
        ) : (
          <div className="date-maps-fallback">
            <span>{mapsError || '手動輸入模式，儲存後仍可一鍵 Google Maps 導航'}</span>
            {name.trim() && (
              <a
                className="link"
                href={buildMapsSearchFallbackUrl(address.trim() ? `${name.trim()} ${address.trim()}` : name.trim())}
                target="_blank"
                rel="noreferrer"
              >
                前往 Google Maps 搜尋地址 ↗
              </a>
            )}
          </div>
        )}

        <input
          className="field big"
          placeholder="地方名稱（必填）"
          value={name}
          maxLength={MAX_NAME}
          required
          autoFocus={!place && !mapsEnabled}
          onChange={(e) => setName(e.target.value)}
          aria-label="地方名稱"
        />

        <label className="label">分類</label>
        <div className="chips">
          {DATE_CATEGORIES.map((c) => (
            <button
              type="button"
              key={c.id}
              className={`chip ${category === c.id ? 'on' : ''}`}
              onClick={() => setCategory(c.id)}
            >
              {c.emoji} {c.label}
            </button>
          ))}
        </div>

        <label className="label">地區</label>
        <div className="chips">
          {DATE_REGIONS.map((r) => (
            <button
              type="button"
              key={r.id}
              className={`chip ${region === r.id ? 'on' : ''}`}
              onClick={() => setRegion(r.id)}
            >
              {r.label}
            </button>
          ))}
        </div>
        <input
          className="field"
          placeholder={region === 'custom' ? '自訂地區（例如：愉景灣、南丫島）' : '細區（可留空，例如：堅尼地城、尖沙咀、東京）'}
          value={customRegion}
          maxLength={MAX_CUSTOM_REGION}
          onChange={(e) => setCustomRegion(e.target.value)}
          aria-label="細區或自訂地區"
        />

        <label className="label">地址</label>
        <input
          className="field"
          placeholder="詳細地址（可留空）"
          value={address}
          maxLength={MAX_ADDRESS}
          onChange={(e) => {
            setAddress(e.target.value)
            if (placeId) {
              setPlaceId(null)
              setLat(null)
              setLng(null)
            }
          }}
          aria-label="地址"
        />

        <label className="label">
          地圖／來源連結
          {normUrl && <span className="date-url-tag">{detectSourceLabel(normUrl)}</span>}
        </label>
        <input
          className="field"
          type="text"
          inputMode="url"
          placeholder="貼上 Google Maps、IG、小紅書或 OpenRice 網址"
          value={sourceUrl}
          maxLength={MAX_SOURCE_URL}
          onChange={(e) => setSourceUrl(e.target.value)}
          aria-label="地圖或來源連結"
        />
        {!urlOk && <p className="error">請輸入有效網址（例如 https://...）</p>}

        <label className="label">備註</label>
        <textarea
          className="field"
          rows={3}
          placeholder="想吃的菜、預約提示、預算、營業時間等"
          value={note}
          maxLength={MAX_NOTE}
          onChange={(e) => setNote(e.target.value)}
          aria-label="備註"
        />

        {onDelete && confirmDelete && (
          <div className="confirm">
            <b>確定刪除此約會地方？</b>
            <div className="sheet-actions">
              <button type="button" className="btn ghost" onClick={() => setConfirmDelete(false)}>取消</button>
              <button type="button" className="btn danger" onClick={onDelete}>確定刪除</button>
            </div>
          </div>
        )}

        <div className="sheet-actions">
          {onDelete && !confirmDelete && (
            <button type="button" className="btn danger" onClick={() => setConfirmDelete(true)}>刪除</button>
          )}
          <button type="button" className="btn ghost" onClick={onClose}>取消</button>
          <button className="btn primary" disabled={!canSave}>{place ? '儲存' : '加入'}</button>
        </div>
      </form>
    </div>
  )
}
