// Google Maps JS API（地圖＋Places API (New)）。冇 key 就唔載入，頁面照用。
import type { Stop } from './types'

const KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined
export const hasMapsKey = !!KEY

// shortcut: 冇裝 @types/google.maps，用寬鬆型別；要改深啲先加 types。
export type GMaps = any

let loading: Promise<GMaps> | null = null

/** 載入一次 Maps JS API，回傳 google.maps（之後用 importLibrary 攞 maps／places）。 */
export function loadMaps(): Promise<GMaps> {
  if (!KEY) return Promise.reject(new Error('未設定 Google 地圖金鑰'))
  loading ??= new Promise((resolve, reject) => {
    const w = window as unknown as Record<string, unknown> & { google?: { maps: GMaps } }
    w.__gmapsReady = () => resolve(w.google!.maps)
    const s = document.createElement('script')
    s.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({
      key: KEY, v: 'weekly', loading: 'async', callback: '__gmapsReady', language: 'zh-HK',
    })}`
    s.async = true
    s.onerror = () => { loading = null; s.remove(); reject(new Error('Google 地圖載入失敗')) }
    document.head.append(s)
  })
  return loading
}

type Place = {
  id: string
  displayName: string
  formattedAddress?: string
  googleMapsURI?: string
  location: { lat(): number; lng(): number }
}

/** 由 Places 結果整一個新地點（未有時間）。 */
export function stopFrom(p: Place): Omit<Stop, 'id'> {
  return { placeId: p.id, name: p.displayName, lat: p.location.lat(), lng: p.location.lng(), cachedAt: Date.now() }
}

export interface DatePlaceGeo {
  name: string
  address: string
  placeId: string
  lat: number
  lng: number
  sourceUrl: string
}

/** 由 Places 結果帶入約會地點名稱、地址、座標同 Google Maps 連結。 */
export function datePlaceFrom(p: Place): DatePlaceGeo {
  const lat = p.location.lat()
  const lng = p.location.lng()
  const fallbackUrl = `https://www.google.com/maps/search/?${new URLSearchParams({
    api: '1',
    query: p.formattedAddress ? `${p.displayName} ${p.formattedAddress}` : p.displayName,
    query_place_id: p.id,
  })}`
  return {
    name: p.displayName ?? '',
    address: p.formattedAddress ?? '',
    placeId: p.id,
    lat,
    lng,
    sourceUrl: p.googleMapsURI || fallbackUrl,
  }
}

/** 用 placeId 重新攞名同座標（Place Details，只要 displayName＋location）。 */
export async function refreshStop(s: Stop): Promise<Stop> {
  const { Place } = await (await loadMaps()).importLibrary('places')
  const p = new Place({ id: s.placeId })
  await p.fetchFields({ fields: ['displayName', 'location'] })
  return { ...s, ...stopFrom(p) }
}
