import { useEffect, useState } from 'react'
import { addDoc, collection, deleteDoc, deleteField, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { db } from './firebase'
import { listenWithRetry } from './listen'

/** 'pet' = 寵物相簿（只有一本，文件 id 固定為 'pet'）；'us' = 兩人嘅相簿。 */
export type AlbumCategory = 'pet' | 'us'

export interface Album {
  id: string
  category: AlbumCategory
  name: string
  emoji: string
  color: string
  /** Google 相簿共享連結 */
  url: string
  /** 自訂封面相（壓縮後嘅 JPEG data URL）；冇就用 emoji＋顏色 */
  cover?: string | null
  createdBy: string
  createdAt: { toMillis(): number } | null
}

export type AlbumInput = Pick<Album, 'name' | 'emoji' | 'color' | 'url' | 'cover'>

export const PET_ALBUM_ID = 'pet'
export const PET_NAME = '寵物'

export const ALBUM_COLORS = ['#e2725b', '#e8a33d', '#5f9471', '#4f86b8', '#8a6bb8', '#c2607e']

/** 只接受 Google 相簿嘅分享連結。 */
export function isGooglePhotosUrl(raw: string) {
  try {
    const u = new URL(raw.trim())
    if (u.protocol !== 'https:') return false
    return u.hostname === 'photos.app.goo.gl' || u.hostname === 'photos.google.com'
  } catch {
    return false
  }
}

const albumsCol = (hid: string) => collection(db!, 'households', hid, 'albums')

export function useAlbums(hid: string) {
  const [albums, setAlbums] = useState<Album[] | null>(null)
  useEffect(() => {
    if (!db || !hid) return
    const q = query(albumsCol(hid), orderBy('createdAt', 'desc'))
    return listenWithRetry((onError) =>
      onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snap) => setAlbums(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Album)),
        onError,
      ),
    )
  }, [hid])
  return albums
}

/** 只訂閱寵物相簿單一文件封面，避免購物頁下載全部相簿的 base64 圖片。 */
export function usePetAlbumCover(hid: string) {
  const [cover, setCover] = useState<string | null>(null)
  useEffect(() => {
    if (!db || !hid) return
    return listenWithRetry((onError) =>
      onSnapshot(
        doc(albumsCol(hid), PET_ALBUM_ID),
        (snap) => setCover((snap.data()?.cover as string | undefined) ?? null),
        onError,
      ),
    )
  }, [hid])
  return cover
}

/** 冇封面相就唔寫 cover 欄位。 */
function withoutEmptyCover({ cover, ...rest }: AlbumInput) {
  return cover ? { ...rest, cover } : rest
}

export function addUsAlbum(hid: string, uid: string, input: AlbumInput) {
  return addDoc(albumsCol(hid), { ...withoutEmptyCover(input), category: 'us', createdBy: uid, createdAt: serverTimestamp() })
}

export function setPetAlbum(hid: string, uid: string, input: AlbumInput) {
  return setDoc(doc(albumsCol(hid), PET_ALBUM_ID), {
    ...withoutEmptyCover(input), category: 'pet', createdBy: uid, createdAt: serverTimestamp(),
  })
}

export function updateAlbum(hid: string, id: string, input: AlbumInput) {
  return updateDoc(doc(albumsCol(hid), id), { ...input, cover: input.cover || deleteField() })
}

export function deleteAlbum(hid: string, id: string) {
  return deleteDoc(doc(albumsCol(hid), id))
}
