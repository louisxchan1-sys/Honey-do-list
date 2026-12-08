/**
 * PROTOTYPE — throwaway. 「我們已經在一起 N 天」＋ 自訂合照。
 * 開：npm run proto  （或 /?proto=together&v=a|b|c|d）
 * 無 Firebase、無儲存：日期同相片只放喺記憶體，重新整理就冇。
 */
import { useMemo, useState } from 'react'
import { Logo } from '../../components/Logo'
import './together.css'

type Variant = 'a' | 'b' | 'c' | 'd'
const VARIANTS: { key: Variant; name: string }[] = [
  { key: 'a', name: 'A 頂欄小徽章' },
  { key: 'b', name: 'B 合照大卡' },
  { key: 'c', name: 'C 兩個頭像＋心' },
  { key: 'd', name: 'D 拍立得＋紀念日' },
]

// 預設示意相（兩個人形），等 Louis 一打開就睇到效果。
const DEMO_PHOTO =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6c9b8"/><stop offset="1" stop-color="#e2725b"/></linearGradient></defs>
  <rect width="400" height="400" fill="url(#g)"/>
  <circle cx="150" cy="160" r="52" fill="#fff8f0"/><rect x="85" y="225" width="130" height="200" rx="65" fill="#fff8f0"/>
  <circle cx="255" cy="175" r="46" fill="#fbe6dc"/><rect x="195" y="232" width="120" height="200" rx="60" fill="#fbe6dc"/>
  <path d="M203 105c-9-16-32-10-30 8 2 14 30 30 30 30s28-16 30-30c2-18-21-24-30-8z" fill="#fff"/>
</svg>`)

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }
const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 86400000)

function useParam(name: string, fallback: string): [string, (v: string) => void] {
  const [v, setV] = useState(() => new URLSearchParams(location.search).get(name) ?? fallback)
  return [v, (nv) => {
    const p = new URLSearchParams(location.search); p.set(name, nv)
    history.replaceState(null, '', `?${p}`); setV(nv)
  }]
}

export function TogetherPrototype() {
  const [variant, setVariant] = useParam('v', 'a')
  const [start, setStart] = useState('2023-02-14')
  const [today, setToday] = useState(iso(new Date()))
  const [countFirstDay, setCountFirstDay] = useState(true) // 開始當日算第 1 日？
  const [photo, setPhoto] = useState<string | null>(DEMO_PHOTO)
  const [photoMe, setPhotoMe] = useState<string | null>(null)
  const [photoPartner, setPhotoPartner] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)

  const s = useMemo(() => {
    const diff = daysBetween(parse(start), parse(today))
    const days = diff + (countFirstDay ? 1 : 0)
    const next100 = Math.ceil((days + 1) / 100) * 100
    const startD = parse(start), todayD = parse(today)
    let nextAnniv = new Date(todayD.getFullYear(), startD.getMonth(), startD.getDate())
    if (nextAnniv < todayD) nextAnniv = new Date(todayD.getFullYear() + 1, startD.getMonth(), startD.getDate())
    const years = nextAnniv.getFullYear() - startD.getFullYear()
    return {
      diff, days, future: diff < 0,
      next100, daysTo100: next100 - days,
      nextAnniv: iso(nextAnniv), years, daysToAnniv: daysBetween(todayD, nextAnniv),
    }
  }, [start, today, countFirstDay])

  const pick = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; if (!f) return
    const r = new FileReader(); r.onload = () => set(r.result as string); r.readAsDataURL(f)
  }

  const days = s.future ? '—' : s.days.toLocaleString()
  const open = () => setEditing(true)

  const counter = (() => {
    switch (variant as Variant) {
      case 'a': return (
        <button className="tg-a" onClick={open}>
          <span className="tg-avatar" style={{ backgroundImage: `url("${photo ?? DEMO_PHOTO}")` }} />
          <span className="tg-a-text">我們已經在一起 <b>{days}</b> 天</span>
          <span className="tg-heart">♥</span>
        </button>
      )
      case 'b': return (
        <button className="tg-b" onClick={open} style={{ backgroundImage: `url("${photo ?? DEMO_PHOTO}")` }}>
          <span className="tg-b-shade" />
          <span className="tg-b-text">
            <small>我們已經在一起</small>
            <span className="tg-b-num">{days}<em>天</em></span>
            <small>由 {start.replaceAll('-', '.')} 開始</small>
          </span>
        </button>
      )
      case 'c': return (
        <button className="tg-c" onClick={open}>
          <span className="tg-c-pair">
            <span className="tg-avatar lg" style={{ backgroundImage: photoMe ? `url("${photoMe}")` : undefined }}>{!photoMe && '我'}</span>
            <span className="tg-c-heart">♥</span>
            <span className="tg-avatar lg alt" style={{ backgroundImage: photoPartner ? `url("${photoPartner}")` : undefined }}>{!photoPartner && '佢'}</span>
          </span>
          <span className="tg-c-text">我們已經在一起 <b>{days}</b> 天</span>
        </button>
      )
      case 'd': return (
        <button className="tg-d" onClick={open}>
          <span className="tg-d-polaroid"><span style={{ backgroundImage: `url("${photo ?? DEMO_PHOTO}")` }} /></span>
          <span className="tg-d-text">
            <small>我們已經在一起</small>
            <span className="tg-d-num">{days} 天</span>
            <span className="tg-d-chips">
              <span>💯 {s.next100} 日 · 仲有 {s.daysTo100} 日</span>
              <span>🎂 {s.years} 週年 · 仲有 {s.daysToAnniv} 日</span>
            </span>
          </span>
        </button>
      )
    }
  })()

  return (
    <div className="app">
      <p className="tg-proto-tag">PROTOTYPE · 唔會儲存 · 撳計數去改日期／相</p>

      {/* 模擬現有 Home 頂欄，睇吓擺喺真實位置嘅感覺 */}
      <header className="topbar">
        <div className="title-row">
          <Logo size={32} />
          <div><h1>Honey-do</h1><p className="muted small">3 件未完成</p></div>
        </div>
      </header>

      {counter}

      <nav className="tabs"><button className="on">未完成</button><button>已完成</button></nav>
      <main className="list">
        {['倒垃圾', '買廁紙', '週末大掃除'].map((t) => (
          <div key={t} className="task"><span className="check" /><span className="task-body"><span className="task-title">{t}</span></span></div>
        ))}
      </main>

      {editing && (
        <div className="sheet-backdrop" onClick={() => setEditing(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h2>我們的日子</h2>
            <label className="label">在一起的第一日</label>
            <input className="field" type="date" value={start} max={today} onChange={(e) => setStart(e.target.value)} />
            {variant === 'c' ? (
              <>
                <label className="label">我的頭像</label>
                <input type="file" accept="image/*" onChange={pick(setPhotoMe)} />
                <label className="label">伴侶的頭像</label>
                <input type="file" accept="image/*" onChange={pick(setPhotoPartner)} />
              </>
            ) : (
              <>
                <label className="label">合照</label>
                <div className="row">
                  <label className="btn ghost tg-file">揀相<input type="file" accept="image/*" hidden onChange={pick(setPhoto)} /></label>
                  <button className="btn ghost" onClick={() => setPhoto(null)}>用示意相</button>
                </div>
              </>
            )}
            <div className="sheet-actions"><button className="btn primary" onClick={() => setEditing(false)}>完成</button></div>
          </div>
        </div>
      )}

      {/* 狀態面板：每次改動都睇到計算結果 */}
      <aside className="tg-state">
        <b>狀態</b>
        <label>開始 <input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label>今日 <input type="date" value={today} onChange={(e) => setToday(e.target.value)} /></label>
        <label><input type="checkbox" checked={countFirstDay} onChange={(e) => setCountFirstDay(e.target.checked)} /> 第一日算「第 1 天」</label>
        <code>相差 {s.diff} 日 → 顯示 {days} 天{s.future ? '（開始日喺未來）' : ''}<br />下個百日：{s.next100}（{s.daysTo100} 日後）<br />下個週年：{s.nextAnniv}（第 {s.years} 年，{s.daysToAnniv} 日後）<br />合照：{photo === DEMO_PHOTO ? '示意' : photo ? '已上載' : '無'}</code>
      </aside>

      <div className="tg-switcher">
        {VARIANTS.map((v) => (
          <button key={v.key} className={variant === v.key ? 'on' : ''} onClick={() => setVariant(v.key)}>{v.name}</button>
        ))}
      </div>
    </div>
  )
}
