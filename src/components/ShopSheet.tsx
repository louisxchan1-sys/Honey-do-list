import { useState, type FormEvent } from 'react'
import { SHOP_CATEGORIES, type ShopCategory, type ShopInput, type ShopItem } from '../lib/shopping'

interface Props {
  item: ShopItem | null
  onSave: (input: ShopInput) => void
  onClose: () => void
  onDelete?: () => void
}

export function ShopSheet({ item, onSave, onClose, onDelete }: Props) {
  const [name, setName] = useState(item?.name ?? '')
  const [qty, setQty] = useState(item?.qty ?? '')
  const [category, setCategory] = useState<ShopCategory>(item?.category ?? 'other')
  const canSave = name.trim() !== ''

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!canSave) return
    onSave({ name: name.trim(), qty: qty.trim(), category })
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form className="sheet" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="sheet-handle" />
        <h2>{item ? '修改項目' : '加入購物清單'}</h2>

        <input className="field big" placeholder="要買咩？" value={name} maxLength={60} required
          autoFocus={!item} onChange={(e) => setName(e.target.value)} aria-label="名稱" />

        <label className="label">數量</label>
        <input className="field" placeholder="可留空，例如 2 盒" value={qty} maxLength={20} onChange={(e) => setQty(e.target.value)} />

        <label className="label">分類</label>
        <div className="chips">
          {SHOP_CATEGORIES.map((c) => (
            <button type="button" key={c.id} className={`chip ${category === c.id ? 'on' : ''}`} onClick={() => setCategory(c.id)}>{c.label}</button>
          ))}
        </div>

        <div className="sheet-actions">
          {onDelete && <button type="button" className="btn danger" onClick={onDelete}>刪除</button>}
          <button type="button" className="btn ghost" onClick={onClose}>取消</button>
          <button className="btn primary" disabled={!canSave}>{item ? '儲存' : '加入'}</button>
        </div>
      </form>
    </div>
  )
}
