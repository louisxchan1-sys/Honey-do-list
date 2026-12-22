import { PetPortrait } from './Pet'
import type { PetDoc } from '../lib/pet'
import { useState } from 'react'
import type { User } from 'firebase/auth'
import { splitShopping, type ShopInput, type ShopItem } from '../lib/shopping'
import { addShopItem, clearBought, deleteShopItem, readdShopItem, setBought, updateShopItem, useShopping } from '../lib/shoppingDb'
import { PET_ALBUM_ID, PET_NAME, useAlbums } from '../lib/albums'
import { haptic } from '../lib/haptics'
import type { Household } from '../lib/types'
import { ShopSheet } from './ShopSheet'

type Editing = { kind: 'new' } | { kind: 'edit'; item: ShopItem } | null

const fire = (p: Promise<unknown>) => p.catch((e) => console.error(e))

/** 奶油撻相（寵物相簿封面）；未設定就顯示目前造型。 */
function PetPhoto({ cover, label, pet }: { pet?: PetDoc | null; cover: string | null | undefined; label: string }) {
  return cover
    ? <span className="album-cover photo pet-photo" style={{ backgroundImage: `url("${cover}")` }} role="img" aria-label={label} />
    : <span className="album-cover pet-photo" aria-hidden="true">{pet ? <PetPortrait pet={pet} /> : '🐾'}</span>
}

export function Shopping({ user, household, pet, petName = PET_NAME }: { user: User; household: Household; pet?: PetDoc | null; petName?: string }) {
  const hid = household.id
  const items = useShopping(hid)
  const petCover = useAlbums(hid)?.find((a) => a.id === PET_ALBUM_ID)?.cover
  const [editing, setEditing] = useState<Editing>(null)
  const [celebrate, setCelebrate] = useState(false)
  const name = (uid: string | null) => (uid && household.memberNames[uid]) || ''

  const { groups, todoCount, bought, recent } = splitShopping(items ?? [])

  function save(input: ShopInput) {
    if (editing?.kind === 'edit') fire(updateShopItem(hid, editing.item.id, input))
    else fire(addShopItem(hid, user.uid, input))
    setEditing(null)
  }

  function toggle(it: ShopItem) {
    haptic(it.done ? 'tap' : 'success')
    if (!it.done && todoCount === 1) setCelebrate(true) // 剔埋最後一項 = 全部買齊
    fire(setBought(hid, user.uid, it.id, !it.done))
  }

  const row = (it: ShopItem) => (
    <li key={it.id} className={`task ${it.done ? 'done' : ''}`}>
      <button className="check" onClick={() => toggle(it)} aria-label={it.done ? '標示為未買' : '標示為已買'}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 12.5 4 4 8-9" /></svg>
      </button>
      <button className="task-body tap" onClick={() => { haptic('tap'); setEditing({ kind: 'edit', item: it }) }}>
        <span className="exp-row"><span className="task-title">{it.name}</span>{it.qty && <span className="muted">{it.qty}</span>}</span>
        <span className="due later">
          {it.done ? `${name(it.boughtBy)} 買咗` : `${name(it.createdBy)} 加`}
        </span>
      </button>
    </li>
  )

  const sheetItem = editing?.kind === 'edit' ? editing.item : null

  return (
    <div className="app">
      <header className="topbar">
        <h1>購物</h1>
        <button className="icon-btn add" onClick={() => setEditing({ kind: 'new' })} aria-label="加入購物項目">＋</button>
      </header>

      <main className="list shopping">
        {items === null ? (
          <p role="status" className="muted center loading">載入中…</p>
        ) : todoCount === 0 && bought.length === 0 ? (
          <div className="empty">
            <PetPhoto pet={pet} cover={petCover} label={petName} />
            <p>清單空晒，{petName}陪你休息一陣 🐾</p>
            <p className="muted">撳右上角「＋」加入要買嘅嘢</p>
          </div>
        ) : (
          <>
            {groups.map((g) => (
              <section key={g.id}>
                <h3 className="group">{g.label}</h3>
                <ul>{g.items.map(row)}</ul>
              </section>
            ))}
            {bought.length > 0 && (
              <section>
                <div className="shop-bought-head">
                  <h3 className="group">已買</h3>
                  <button className="btn ghost" onClick={() => { haptic('tap'); fire(clearBought(hid, items)) }}>清除已買</button>
                </div>
                <ul>{bought.map(row)}</ul>
              </section>
            )}
          </>
        )}

        {recent.length > 0 && (
          <section>
            <h3 className="group">最近買過</h3>
            <div className="chips">
              {recent.map((it) => (
                <button key={it.id} className="chip" aria-label={`重新加入${it.name}`}
                  onClick={() => { haptic('tap'); fire(readdShopItem(hid, user.uid, it.id)) }}>＋ {it.name}</button>
              ))}
            </div>
          </section>
        )}
      </main>

      {editing && (
        <ShopSheet
          item={sheetItem}
          onSave={save}
          onClose={() => setEditing(null)}
          onDelete={sheetItem ? () => { fire(deleteShopItem(hid, sheetItem.id)); setEditing(null) } : undefined}
        />
      )}

      {celebrate && (
        <div className="urgent-pop shop-done" role="alertdialog" aria-labelledby="shop-done-title" onClick={() => setCelebrate(false)}>
          <div className="urgent-inner" onClick={(e) => e.stopPropagation()}>
            <PetPhoto pet={pet} cover={petCover} label={petName} />
            <h2 id="shop-done-title" className="urgent-name">全部買齊！</h2>
            <p className="urgent-who">{petName}話你哋好叻 🎉</p>
            <button className="urgent-ok" autoFocus onClick={() => setCelebrate(false)}>好嘢！</button>
          </div>
        </div>
      )}
    </div>
  )
}
