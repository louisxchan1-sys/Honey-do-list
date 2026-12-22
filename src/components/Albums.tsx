import { useState } from 'react'
import type { User } from 'firebase/auth'
import {
  PET_ALBUM_ID, PET_NAME, addUsAlbum, deleteAlbum, setPetAlbum, updateAlbum, useAlbums,
  type Album, type AlbumInput,
} from '../lib/albums'
import type { Household } from '../lib/types'
import { AlbumSheet } from './AlbumSheet'

type Editing = { kind: 'pet' } | { kind: 'new' } | { kind: 'edit'; album: Album } | null

const fire = (p: Promise<unknown>) => p.catch((e) => console.error(e))

function AlbumCard({ album, onEdit }: { album: Album; onEdit: () => void }) {
  return (
    <li className="album">
      <a className="album-open" href={album.url} target="_blank" rel="noopener noreferrer">
        {album.cover
          ? <span className="album-cover photo" style={{ backgroundImage: `url("${album.cover}")` }} />
          : <span className="album-cover" style={{ background: album.color }}>{album.emoji}</span>}
        <span className="album-name">{album.name}</span>
      </a>
      <button className="album-edit" onClick={onEdit} aria-label={`修改 ${album.name}`}>⋯</button>
    </li>
  )
}

export function Albums({ user, household, petName = PET_NAME }: { user: User; household: Household; petName?: string }) {
  const albums = useAlbums(household.id)
  const [editing, setEditing] = useState<Editing>(null)
  const hid = household.id
  const me = user.uid

  const pet = albums?.find((a) => a.id === PET_ALBUM_ID) ?? null
  const ours = (albums ?? []).filter((a) => a.category === 'us')
  const petHeading = pet && pet.name !== PET_NAME ? pet.name : petName

  function save(input: AlbumInput) {
    if (!editing) return
    if (editing.kind === 'pet') fire(setPetAlbum(hid, me, input))
    else if (editing.kind === 'new') fire(addUsAlbum(hid, me, input))
    else fire(updateAlbum(hid, editing.album.id, input))
    setEditing(null)
  }

  const sheetAlbum = editing?.kind === 'edit' ? editing.album : null
  const sheetIsPet = editing?.kind === 'pet' || sheetAlbum?.category === 'pet'

  return (
    <div className="app">
      <header className="topbar">
        <div className="title-row">
          <div>
            <h1>相簿</h1>
            <p className="muted small">相片和影片都存在 Google 相簿</p>
          </div>
        </div>
        <button className="icon-btn add" onClick={() => setEditing({ kind: 'new' })} aria-label="新增相簿">＋</button>
      </header>

      <main className="list">
        {albums === null ? (
          <p role="status" className="muted center loading">載入中…</p>
        ) : (
          <>
            <h3 className="group">{petHeading}</h3>
            {pet ? (
              <ul className="albums pet"><AlbumCard album={pet} onEdit={() => setEditing({ kind: 'edit', album: pet })} /></ul>
            ) : (
              <button className="album-placeholder" onClick={() => setEditing({ kind: 'pet' })}>
                <span className="album-cover">🐾</span>
                <span>設定{petName}的相簿連結</span>
              </button>
            )}

            <h3 className="group">我們</h3>
            {ours.length === 0 ? (
              <div className="empty albums-empty">
                <p>還未有相簿。</p>
                <p className="muted small">按右上角「＋」加入 Google 相簿的共享相簿。</p>
              </div>
            ) : (
              <ul className="albums">
                {ours.map((a) => <AlbumCard key={a.id} album={a} onEdit={() => setEditing({ kind: 'edit', album: a })} />)}
              </ul>
            )}
          </>
        )}
      </main>

      {editing && (
        <AlbumSheet
          album={sheetAlbum}
          isPet={sheetIsPet}
          defaultName={sheetIsPet ? petName : ''}
          onSave={save}
          onClose={() => setEditing(null)}
          onDelete={sheetAlbum ? () => { fire(deleteAlbum(hid, sheetAlbum.id)); setEditing(null) } : undefined}
        />
      )}
    </div>
  )
}
