import { useEffect, useState } from 'react'
import { addDoc, collection, deleteDoc, deleteField, doc, FieldPath, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from 'firebase/firestore'
import { db } from './firebase'
import { tripDates } from './itinerary'
import { listenWithRetry } from './listen'
import type { Stop, Trip, TripInput } from './types'

const tripsCol = (hid: string) => collection(db!, 'households', hid, 'trips')

export function useTrips(hid: string) {
  const [trips, setTrips] = useState<Trip[] | null>(null)
  useEffect(() => {
    if (!db || !hid) return
    const q = query(tripsCol(hid), orderBy('startDate', 'desc'))
    return listenWithRetry((onError) =>
      onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snap) => setTrips(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Trip)),
        onError,
      ),
    )
  }, [hid])
  return trips
}

export function addTrip(hid: string, uid: string, input: TripInput) {
  return addDoc(tripsCol(hid), { ...input, days: {}, createdBy: uid, createdAt: serverTimestamp() })
}

/** 改日子時，範圍外嗰幾日嘅地點會一併刪走。 */
export function updateTrip(hid: string, trip: Trip, input: TripInput) {
  const keep = new Set(tripDates(input.startDate, input.endDate))
  const drops = Object.keys(trip.days).filter((d) => !keep.has(d)).flatMap((d) => [new FieldPath('days', d), deleteField()])
  return updateDoc(doc(tripsCol(hid), trip.id), 'name', input.name, 'startDate', input.startDate, 'endDate', input.endDate, ...drops)
}

export function deleteTrip(hid: string, id: string) {
  return deleteDoc(doc(tripsCol(hid), id))
}

/** 每次寫一整日：兩人改唔同日子唔會互相蓋過；同一日就 last-write-wins。 */
export function setDayStops(hid: string, tripId: string, date: string, stops: Stop[]) {
  const clean = stops.map(({ time, ...s }) => (time ? { ...s, time } : s))
  return updateDoc(doc(tripsCol(hid), tripId), new FieldPath('days', date), clean.length ? clean : deleteField())
}
