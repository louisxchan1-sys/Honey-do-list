import { PetPortrait } from './Pet'
import type { PetDoc } from '../lib/pet'
import { useState, type FormEvent } from 'react'
import type { User } from 'firebase/auth'
import { splitShopping, type ShopInput, type ShopItem } from '../lib/shopping'
import { addShopItem, clearBought, deleteShopItem, readdShopItem, setBought, updateShopItem, useShopping } from '../lib/shoppingDb'
import { PET_NAME, usePetAlbumCover } from '../lib/albums'
import { haptic } from '../lib/haptics'
import { fire, showToast } from '../lib/toast'
import { useEscape } from '../lib/useEscape'
import type { Household } from '../lib/types'
import { ShopSheet } from './ShopSheet'

type Editing = { kind: 'new' } | { kind: 'edit'; item: ShopItem } | null

/** 寵物相（寵物相簿封面）；未設定就顯示目前造型。 */
function PetPhoto({ cover, label, pet }: { pet?: PetDoc | null; cover: string | null | undefined; label: string }) {
  return cover
    ? <span className="album-cover photo pet-photo" style={{ backgroundImage: `url("${cover}")` }} role="img" aria-label={label} />
    : <span className="album-cover pet-photo" aria-hidden="true">{pet ? <PetPortrait pet={pet} /> : '🐾'}</span>
}

export function Shopping({ user, household, pet, petName = PET_NAME }: { user: User; household: Household; pet?: PetDoc | null; petName?: string }) {
  const hid = household.id
  const items = useShopping(hid)
  const petCover = usePetAlbumCover(hid)
  const [editing, setEditing] = useState<Editing>(null)
  const [quickName, setQuickName] = useState('')
  const [celebrate, setCelebrate] = useState(false)
  const name = (uid: string | null) => (uid && household.memberNames[uid]) || ''
  const catLabel = petName === PET_NAME ? '小貓' : petName

  useEscape(() => setCelebrate(false), celebrate)

  const { groups, todoCount, bought, recent } = splitShopping(items ?? [])
  const openNames = new Set((items ?? []).filter((i) => !i.done && !i.cleared).map((i) => i.name.trim().toLowerCase()))

  function save(input: ShopInput) {
    if (editing?.kind === 'edit') fire(updateShopItem(hid, editing.item.id, input), '未能更新購物項目。')
    else fire(addShopItem(hid, user.uid, input), '未能加入購物項目。')
    setEditing(null)
  }

  function quickAdd(e: FormEvent) {
    e.preventDefault()
    const trimmed = quickName.trim()
    if (!trimmed) return
    haptic('tap')
    fire(addShopItem(hid, user.uid, { name: trimmed, qty: '', category: 'other' }), '未能加入購物項目。')
    setQuickName('')
  }

  function readd(it: ShopItem) {
    if (openNames.has(it.name.trim().toLowerCase())) {
      showToast(`「${it.name}」已在清單中`, { tone: 'info' })
      return
    }
    haptic('tap')
    fire(readdShopItem(hid, user.uid, it.id), '未能重新加入購物項目。')
  }

  function toggle(it: ShopItem) {
    haptic(it.done ? 'tap' : 'success')
    if (!it.done && todoCount === 1) setCelebrate(true)
    fire(setBought(hid, user.uid, it.id, !it.done), '未能更新購買狀態。')
  }

  const row = (it: ShopItem) => (
    <li key={it.id} className={`task ${it.done ? 'done' : ''}`}>
      <button className="check" onClick={() => toggle(it)} aria-label={it.done ? '標示為未買' : '標示為已買'}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 12.5 4 4 8-9" /></svg>
      </button>
      <button className="task-body tap" onClick={() => { haptic('tap'); setEditing({ kind: 'edit', item: it }) }}>
        <span className="exp-row"><span className="task-title">{it.name}</span>{it.qty && <span className="muted">{it.qty}</span>}</span>
        <span className="due later">
          {it.done ? `${name(it.boughtBy)} 已買` : `${name(it.createdBy)} 加入`}
        </span>
      </button>
    </li>
  )

  const sheetItem = editing?.kind === 'edit' ? editing.item : null

  return (
    <div className="app">
      <header className="topbar">
        <h1>購物清單</h1>
        <button className="icon-btn add tap" onClick={() => setEditing({ kind: 'new' })} aria-label="詳細加入購物項目">＋</button>
      </header>

      <form className="shop-quick" onSubmit={quickAdd}>
        <input
          className="field"
          placeholder="快速加入要買的東西…"
          value={quickName}
          maxLength={60}
          onChange={(e) => setQuickName(e.target.value)}
          aria-label="快速加入購物項目"
        />
        <button type="submit" className="btn primary" disabled={!quickName.trim()}>加入</button>
      </form>

      <main className="list shopping">
        {items === null ? (
          <p role="status" className="muted center loading">載入中…</p>
        ) : todoCount === 0 && bought.length === 0 ? (
          <div className="empty">
            <PetPhoto pet={pet} cover={petCover} label={catLabel} />
            <p>清單已清空，{catLabel}陪你休息一會 🐾</p>
            <p className="muted small">於上方直接輸入或按右上角「＋」加入分類項目。</p>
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
                  <button className="btn ghost" onClick={() => { haptic('tap'); fire(clearBought(hid, items), '未能清除已買項目。') }}>清除已買</button>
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
                <span key={it.id} className="recent-chip-wrap">
                  <button
                    type="button"
                    className="chip"
                    aria-label={`重新加入${it.name}`}
                    onClick={() => readd(it)}
                  >
                    ＋ {it.name}
                  </button>
                  <button
                    type="button"
                    className="recent-chip-del"
                    aria-label={`從最近買過移除${it.name}`}
                    onClick={() => { haptic('tap'); fire(deleteShopItem(hid, it.id), '未能移除紀錄。') }}
                  >
                    ×
                  </button>
                </span>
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
          onDelete={sheetItem ? () => { fire(deleteShopItem(hid, sheetItem.id), '未能刪除購物項目。'); setEditing(null) } : undefined}
        />
      )}

      {celebrate && (
        <div className="urgent-pop shop-done" role="alertdialog" aria-modal="true" aria-labelledby="shop-done-title" onClick={() => setCelebrate(false)}>
          <div className="urgent-inner" onClick={(e) => e.stopPropagation()}>
            <PetPhoto pet={pet} cover={petCover} label={catLabel} />
            <h2 id="shop-done-title" className="urgent-name">全部買齊！</h2>
            <p className="urgent-who">{catLabel}讚你們做得好 🎉</p>
            <button className="urgent-ok" autoFocus onClick={() => setCelebrate(false)}>太好了！</button>
          </div>
        </div>
      )}
    </div>
  )
}
