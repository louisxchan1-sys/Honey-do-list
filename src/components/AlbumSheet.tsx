import { useState, type FormEvent } from 'react'
import { ALBUM_COLORS, isGooglePhotosUrl, type Album, type AlbumInput } from '../lib/albums'

const EMOJIS = ['📷', '❤️', '✈️', '🎂', '🍰', '🏖️', '🎄', '🐾', '🐶', '🐱', '🌸', '🍜']

interface Props {
  album: Album | null // null = 新相簿
  isPet: boolean
  defaultName: string
  onSave: (input: AlbumInput) => void
  onDelete?: () => void
  onClose: () => void
}

export function AlbumSheet({ album, isPet, defaultName, onSave, onDelete, onClose }: Props) {
  const [name, setName] = useState(album?.name ?? defaultName)
  const [emoji, setEmoji] = useState(album?.emoji ?? (isPet ? '🐾' : '📷'))
  const [color, setColor] = useState(album?.color ?? ALBUM_COLORS[0])
  const [url, setUrl] = useState(album?.url ?? '')
  const [confirming, setConfirming] = useState(false)

  const urlBad = url.trim() !== '' && !isGooglePhotosUrl(url)
  const canSave = name.trim() !== '' && isGooglePhotosUrl(url)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!canSave) return
    onSave({ name: name.trim(), emoji, color, url: url.trim() })
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText()
      if (text) setUrl(text.trim())
    } catch {
      /* 瀏覽器唔准讀剪貼簿就由用戶自己貼 */
    }
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form className="sheet" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="sheet-handle" />
        <h2>{album ? '修改相簿' : isPet ? `設定${defaultName}的相簿` : '新增相簿'}</h2>

        <input className="field big" placeholder="相簿名稱，例如 2026 日本行" value={name}
          autoFocus={!album && !isPet} onChange={(e) => setName(e.target.value)} maxLength={40} />

        <label className="label">Google 相簿分享連結</label>
        <div className="row">
          <input className="field" inputMode="url" placeholder="https://photos.app.goo.gl/…" value={url}
            onChange={(e) => setUrl(e.target.value)} />
          <button type="button" className="btn ghost" onClick={paste}>貼上</button>
        </div>
        {urlBad && <p className="error">請貼 Google 相簿的分享連結（photos.app.goo.gl 或 photos.google.com）。</p>}
        <p className="muted small">在 Google 相簿開啟共享相簿 → 分享 → 複製連結。記得把伴侶加入為成員，兩人就可以一齊上載相片和影片。</p>

        <label className="label">封面</label>
        <div className="chips">
          {EMOJIS.map((e) => (
            <button type="button" key={e} className={`chip emoji ${emoji === e ? 'on' : ''}`} onClick={() => setEmoji(e)}>{e}</button>
          ))}
        </div>
        <div className="swatches">
          {ALBUM_COLORS.map((c) => (
            <button type="button" key={c} aria-label={`顏色 ${c}`} className={`swatch ${color === c ? 'on' : ''}`}
              style={{ background: c }} onClick={() => setColor(c)} />
          ))}
        </div>

        {confirming ? (
          <div className="confirm">
            <p>刪除這個相簿入口？Google 相簿內的相片不會受影響。</p>
            <div className="sheet-actions">
              <button type="button" className="btn ghost" onClick={() => setConfirming(false)}>取消</button>
              <button type="button" className="btn danger" onClick={onDelete}>確認刪除</button>
            </div>
          </div>
        ) : (
          <div className="sheet-actions">
            {onDelete && <button type="button" className="btn danger" onClick={() => setConfirming(true)}>刪除</button>}
            <button type="button" className="btn ghost" onClick={onClose}>取消</button>
            <button className="btn primary" disabled={!canSave}>{album ? '儲存' : '加入'}</button>
          </div>
        )}
      </form>
    </div>
  )
}
