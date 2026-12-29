import { useEffect, useState } from 'react'
import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore'
import { db } from './firebase'
import { listenWithRetry } from './listen'
import {
  newDatePlaceDoc,
  normalizeReview,
  sanitizeDatePlaceInput,
  type DatePlace,
  type DatePlaceInput,
  type DateReview,
} from './datePlaces'

const datePlacesCol = (hid: string) => collection(db!, 'households', hid, 'datePlaces')

/** 家庭共用的「想去的約會地方」清單，null = 載入中。 */
export function useDatePlaces(hid: string) {
  const [places, setPlaces] = useState<DatePlace[] | null>(null)
  useEffect(() => {
    if (!db || !hid) return
    const q = query(datePlacesCol(hid), orderBy('createdAt', 'desc'))
    return listenWithRetry((onError) =>
      onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snap) => setPlaces(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as DatePlace)),
        onError,
      ),
    )
  }, [hid])
  return places
}

export function addDatePlace(hid: string, uid: string, input: DatePlaceInput) {
  return addDoc(datePlacesCol(hid), newDatePlaceDoc(uid, input, serverTimestamp()))
}

export function updateDatePlace(hid: string, id: string, input: DatePlaceInput) {
  return updateDoc(doc(datePlacesCol(hid), id), {
    ...sanitizeDatePlaceInput(input),
    updatedAt: serverTimestamp(),
  })
}

/** 只切換自己嘅「想去」心心，唔影響對方。 */
export function toggleDateWant(hid: string, id: string, uid: string, want: boolean) {
  return updateDoc(doc(datePlacesCol(hid), id), {
    [`wants.${uid}`]: want ? true : deleteField(),
    updatedAt: serverTimestamp(),
  })
}

/** 標記為「已去過」並同時更新或清空自己嘅簡評。 */
export function markDateVisited(
  hid: string,
  id: string,
  uid: string,
  visitedDate: string,
  review: Partial<DateReview> | null,
) {
  const hasReview = Boolean(review && (review.rating != null || review.revisit != null || (review.comment ?? '').trim() !== ''))
  const patch: Record<string, unknown> = {
    status: 'visited',
    visitedDate: visitedDate || null,
    [`reviews.${uid}`]: hasReview ? normalizeReview(review!) : deleteField(),
    updatedAt: serverTimestamp(),
  }
  return updateDoc(doc(datePlacesCol(hid), id), patch)
}

/** 改返做「想去」。 */
export function reopenDateWant(hid: string, id: string) {
  return updateDoc(doc(datePlacesCol(hid), id), {
    status: 'want',
    visitedDate: null,
    updatedAt: serverTimestamp(),
  })
}

/** 更新或清空自己嘅打卡簡評（唔影響對方評語）。 */
export function saveDateReview(hid: string, id: string, uid: string, review: Partial<DateReview> | null) {
  const hasContent = review && (review.rating != null || review.revisit != null || (review.comment ?? '').trim() !== '')
  return updateDoc(doc(datePlacesCol(hid), id), {
    [`reviews.${uid}`]: hasContent ? normalizeReview(review) : deleteField(),
    updatedAt: serverTimestamp(),
  })
}

export function deleteDatePlace(hid: string, id: string) {
  return deleteDoc(doc(datePlacesCol(hid), id))
}
