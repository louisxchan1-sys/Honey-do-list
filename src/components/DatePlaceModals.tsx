import { useEffect, useRef, useState, type FormEvent } from 'react'
import { dateLabel } from '../lib/calendar'
import { todayISO } from '../lib/dates'
import { haptic } from '../lib/haptics'
import { useEscape } from '../lib/useEscape'
import {
  DATE_CATEGORIES,
  DATE_REGIONS,
  MAX_COMMENT,
  REVISIT_OPTIONS,
  buildCalendarTaskInput,
  buildMapsNavUrl,
  categoryInfo,
  detectSourceLabel,
  isMutualWant,
  pickRandomPlace,
  regionDisplay,
  revisitLabel,
  type DateCategory,
  type DatePlace,
  type DateRegion,
  type DateReview,
  type RevisitChoice,
} from '../lib/datePlaces'
import type { Household, TaskInput } from '../lib/types'

/** 找出下一個星期六或星期日（YYYY-MM-DD）。 */
function nextWeekendISO(targetDay: 0 | 6): string {
  const now = new Date()
  const diff = (targetDay - now.getDay() + 7) % 7
  return todayISO(diff === 0 ? 7 : diff)
}

/* ---------- 1. 隨機抽籤「今日去邊度？」 ---------- */

export function RandomDrawSheet({
  places,
  members,
  hasPartner,
  onClose,
  onSchedule,
  onShare,
}: {
  places: DatePlace[]
  members: string[]
  hasPartner: boolean
  onClose: () => void
  onSchedule: (place: DatePlace) => void
  onShare: (place: DatePlace, fromDraw: boolean) => void
}) {
  const [category, setCategory] = useState<DateCategory | 'all'>('all')
  const [region, setRegion] = useState<DateRegion | 'all'>('all')
  const [mutualOnly, setMutualOnly] = useState(false)
  const [rolling, setRolling] = useState(false)
  const [previewName, setPreviewName] = useState('')
  const [picked, setPicked] = useState<DatePlace | null>(null)
  const timerRef = useRef<number | null>(null)

  const pool = places.filter((p) => {
    if (p.status !== 'want') return false
    if (category !== 'all' && p.category !== category) return false
    if (region !== 'all' && p.region !== region) return false
    if (mutualOnly && !isMutualWant(p, members)) return false
    return true
  })

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
  }, [])

  useEscape(onClose)

  function draw() {
    if (pool.length === 0) return
    haptic('tap')
    const { picked: next } = pickRandomPlace(places, { category, region, mutualOnly, excludeId: picked?.id ?? null }, members)
    if (!next) return

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced || pool.length === 1) {
      setPicked(next)
      setPreviewName('')
      setRolling(false)
      haptic('success')
      return
    }

    setRolling(true)
    setPicked(null)
    let step = 0
    const totalSteps = 8
    const tick = () => {
      if (step < totalSteps) {
        const sample = pool[step % pool.length]
        setPreviewName(sample.name)
        step += 1
        timerRef.current = window.setTimeout(tick, 55 + step * 12)
      } else {
        setRolling(false)
        setPreviewName('')
        setPicked(next)
        haptic('success')
      }
    }
    tick()
  }

  const mutualCount = places.filter((p) => p.status === 'want' && isMutualWant(p, members)).length

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet date-draw-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="隨機抽籤">
        <div className="sheet-handle" />
        <h2>🎲 今日去哪裏？</h2>

        <div className="chips">
          <button
            type="button"
            className={`chip ${mutualOnly ? 'on' : ''}`}
            disabled={rolling || members.length < 2 || mutualCount === 0}
            onClick={() => { setMutualOnly((v) => !v); setPicked(null) }}
          >
            ❤️❤️ 兩個人都想去{mutualCount > 0 ? ` (${mutualCount})` : ''}
          </button>
        </div>

        <label className="label">分類</label>
        <div className="chips">
          <button type="button" disabled={rolling} className={`chip ${category === 'all' ? 'on' : ''}`} onClick={() => { setCategory('all'); setPicked(null) }}>
            全部
          </button>
          {DATE_CATEGORIES.map((c) => (
            <button
              type="button"
              key={c.id}
              disabled={rolling}
              className={`chip ${category === c.id ? 'on' : ''}`}
              onClick={() => { setCategory(c.id); setPicked(null) }}
            >
              {c.emoji} {c.label}
            </button>
          ))}
        </div>

        <label className="label">地區</label>
        <div className="chips">
          <button type="button" disabled={rolling} className={`chip ${region === 'all' ? 'on' : ''}`} onClick={() => { setRegion('all'); setPicked(null) }}>
            全部
          </button>
          {DATE_REGIONS.map((r) => (
            <button
              type="button"
              key={r.id}
              disabled={rolling}
              className={`chip ${region === r.id ? 'on' : ''}`}
              onClick={() => { setRegion(r.id); setPicked(null) }}
            >
              {r.label}
            </button>
          ))}
        </div>

        <div className={`date-draw-stage ${rolling ? 'rolling' : ''} ${picked ? 'picked' : ''}`}>
          {rolling ? (
            <div className="date-draw-roll">
              <span className="date-draw-dice">🎲</span>
              <strong>{previewName}</strong>
            </div>
          ) : picked ? (
            <div className="date-draw-result">
              <div className="date-draw-badges">
                <span className="pill both">{categoryInfo(picked.category).emoji} {categoryInfo(picked.category).label}</span>
                <span className="pill me">{regionDisplay(picked)}</span>
                {isMutualWant(picked, members) && <span className="pill partner">❤️❤️ 都想去</span>}
              </div>
              <h3 className="date-draw-name">{picked.name}</h3>
              {picked.address && <p className="muted small">📍 {picked.address}</p>}
              {picked.note && <p className="date-draw-note">{picked.note}</p>}
              <div className="date-draw-links">
                <a className="btn ghost date-mini-btn" href={buildMapsNavUrl(picked)} target="_blank" rel="noreferrer">
                  導航 ↗
                </a>
                <button type="button" className="btn ghost date-mini-btn" onClick={() => onSchedule(picked)}>
                  📅 約時間
                </button>
                <button type="button" className="btn ghost date-mini-btn" disabled={!hasPartner} onClick={() => onShare(picked, true)}>
                  💬 分享
                </button>
              </div>
            </div>
          ) : (
            <p className="date-draw-count">
              {pool.length > 0 ? `符合條件：${pool.length} 個地方` : '未有符合條件的想去地方'}
            </p>
          )}
        </div>

        <div className="sheet-actions">
          <button type="button" className="btn ghost" onClick={onClose}>關閉</button>
          <button type="button" className="btn primary" disabled={pool.length === 0 || rolling} onClick={draw}>
            {picked ? '🎲 再抽一次' : '🎲 立即抽籤'}
          </button>
        </div>
      </div>
    </div>
  )
}

/* ---------- 2. 已去過打卡與簡評 ---------- */

export function VisitCheckInSheet({
  place,
  household,
  myUid,
  onSave,
  onReopenWant,
  onClose,
}: {
  place: DatePlace
  household: Household
  myUid: string
  onSave: (visitedDate: string, review: Partial<DateReview> | null) => void
  onReopenWant?: () => void
  onClose: () => void
}) {
  const existing = place.reviews?.[myUid]
  const partnerUid = household.members.find((m) => m !== myUid)
  const partnerReview = partnerUid ? place.reviews?.[partnerUid] : undefined
  const partnerName = partnerUid ? household.memberNames[partnerUid] ?? '對方' : '對方'

  const [visitedDate, setVisitedDate] = useState(() => place.visitedDate ?? todayISO())
  const [rating, setRating] = useState<number | null>(existing?.rating ?? null)
  const [revisit, setRevisit] = useState<RevisitChoice | null>(existing?.revisit ?? null)
  const [comment, setComment] = useState(existing?.comment ?? '')

  useEscape(onClose)

  function submit(e: FormEvent) {
    e.preventDefault()
    onSave(visitedDate, { rating, revisit, comment })
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form className="sheet" role="dialog" aria-modal="true" aria-label="打卡簡評" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="sheet-handle" />
        <h2>{place.status === 'visited' ? '打卡簡評' : '標記已去過'} · {place.name}</h2>

        <label className="label">去過日期</label>
        <input
          className="field"
          type="date"
          value={visitedDate}
          onChange={(e) => setVisitedDate(e.target.value)}
          aria-label="去過日期"
        />

        <label className="label">推薦度</label>
        <div className="date-stars" role="group" aria-label="推薦星級">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              type="button"
              key={n}
              className={`date-star tap ${(rating ?? 0) >= n ? 'on' : ''}`}
              aria-label={`${n} 粒星`}
              aria-pressed={rating === n}
              onClick={() => { haptic('tap'); setRating(rating === n ? null : n) }}
            >
              ★
            </button>
          ))}
          {rating && <span className="muted small">{rating} / 5</span>}
        </div>

        <label className="label">會否再去？</label>
        <div className="segmented">
          {REVISIT_OPTIONS.map((o) => (
            <button
              type="button"
              key={o.id}
              className={revisit === o.id ? 'on' : ''}
              onClick={() => setRevisit(revisit === o.id ? null : o.id)}
            >
              {o.label}
            </button>
          ))}
        </div>

        <label className="label">簡短評語</label>
        <textarea
          className="field"
          rows={3}
          maxLength={MAX_COMMENT}
          placeholder="必點菜式、環境、小感想（可留空）"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          aria-label="簡短評語"
        />

        {partnerReview && (partnerReview.rating != null || partnerReview.revisit != null || partnerReview.comment) && (
          <div className="date-partner-review">
            <strong>{partnerName} 的簡評</strong>
            <div className="date-review-meta">
              {partnerReview.rating != null && <span>{'★'.repeat(partnerReview.rating)}</span>}
              {partnerReview.revisit && <span className="pill partner">{revisitLabel(partnerReview.revisit)}</span>}
            </div>
            {partnerReview.comment && <p>{partnerReview.comment}</p>}
          </div>
        )}

        <div className="sheet-actions">
          {place.status === 'visited' && onReopenWant && (
            <button type="button" className="btn ghost" onClick={onReopenWant}>改回想去</button>
          )}
          <button type="button" className="btn ghost" onClick={onClose}>取消</button>
          <button className="btn primary">儲存打卡</button>
        </div>
      </form>
    </div>
  )
}

/* ---------- 3. 一鍵加入日曆約會 ---------- */

export function ScheduleDateSheet({
  place,
  onConfirm,
  onClose,
}: {
  place: DatePlace
  onConfirm: (input: TaskInput) => void
  onClose: () => void
}) {
  const [date, setDate] = useState(() => nextWeekendISO(6))
  const [time, setTime] = useState('19:00')
  const [title, setTitle] = useState(`約會：${place.name}`)
  const [extraNote, setExtraNote] = useState(place.note)

  useEscape(onClose)

  const quick = [
    { label: '今日', value: todayISO() },
    { label: '明日', value: todayISO(1) },
    { label: '星期六', value: nextWeekendISO(6) },
    { label: '星期日', value: nextWeekendISO(0) },
  ]

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!date || !title.trim()) return
    onConfirm(buildCalendarTaskInput(place, { date, time, title, extraNote }))
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form className="sheet" role="dialog" aria-modal="true" aria-label="加入約會任務" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="sheet-handle" />
        <h2>📅 加入約會任務</h2>

        <input
          className="field big"
          value={title}
          maxLength={120}
          required
          onChange={(e) => setTitle(e.target.value)}
          aria-label="約會標題"
        />

        <label className="label">日期</label>
        <div className="chips">
          {quick.map((q) => (
            <button type="button" key={q.label} className={`chip ${date === q.value ? 'on' : ''}`} onClick={() => setDate(q.value)}>
              {q.label}
            </button>
          ))}
        </div>
        <div className="date-time-grid">
          <input className="field" type="date" required value={date} onChange={(e) => setDate(e.target.value)} aria-label="約會日期" />
          <input className="field" type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="約會時間" />
        </div>

        <label className="label">備註（自動附地址與地圖連結）</label>
        <textarea
          className="field"
          rows={2}
          maxLength={300}
          placeholder="集合地點、訂枱資料等（可留空）"
          value={extraNote}
          onChange={(e) => setExtraNote(e.target.value)}
          aria-label="約會備註"
        />

        <p className="muted small">會建立一項「一齊」任務並同步顯示於行事曆，不會寫入 Google 日曆。</p>
        <div className="sheet-actions">
          <button type="button" className="btn ghost" onClick={onClose}>取消</button>
          <button className="btn primary" disabled={!date || !title.trim()}>加入任務與日曆</button>
        </div>
      </form>
    </div>
  )
}

/* ---------- 4. 地點詳情 Sheet ---------- */

export function DatePlaceDetailSheet({
  place,
  household,
  myUid,
  onToggleWant,
  onEdit,
  onVisit,
  onSchedule,
  onShare,
  onClose,
}: {
  place: DatePlace
  household: Household
  myUid: string
  onToggleWant: () => void
  onEdit: () => void
  onVisit: () => void
  onSchedule: () => void
  onShare: () => void
  onClose: () => void
}) {
  const cat = categoryInfo(place.category)
  const partnerUid = household.members.find((m) => m !== myUid)
  const myWant = place.wants?.[myUid] === true
  const partnerWant = partnerUid ? place.wants?.[partnerUid] === true : false
  const mutual = isMutualWant(place, household.members)
  const myName = household.memberNames[myUid] ?? '我'
  const partnerName = partnerUid ? household.memberNames[partnerUid] ?? '對方' : ''
  const navUrl = buildMapsNavUrl(place)

  useEscape(onClose)

  const reviewEntries = household.members
    .map((uid) => ({ uid, name: household.memberNames[uid] ?? '成員', review: place.reviews?.[uid] }))
    .filter((e): e is { uid: string; name: string; review: DateReview } =>
      Boolean(e.review && (e.review.rating != null || e.review.revisit != null || e.review.comment)),
    )

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet date-detail-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={place.name}>
        <div className="sheet-handle" />
        <div className="date-detail-head">
          <h2>{cat.emoji} {place.name}</h2>
          {place.status === 'want' && (
            <button
              type="button"
              className={`date-heart-btn tap ${myWant ? 'on' : ''}`}
              aria-label={myWant ? '取消想去心心' : '點亮想去心心'}
              aria-pressed={myWant}
              onClick={onToggleWant}
            >
              {myWant ? '❤️' : '♡'}
            </button>
          )}
        </div>

        <div className="date-meta-row">
          <span className="pill both">{cat.label}</span>
          <span className="pill me">{regionDisplay(place)}</span>
          {place.status === 'visited' && (
            <span className="pill me">✓ {place.visitedDate ? `${dateLabel(place.visitedDate)} 去過` : '已去過'}</span>
          )}
          {mutual && <span className="pill partner">❤️❤️ 兩個人都想去</span>}
          {!mutual && myWant && <span className="pill me">❤️ {myName} 想去</span>}
          {!mutual && partnerWant && <span className="pill partner">❤️ {partnerName} 想去</span>}
        </div>

        {place.address && <p className="date-detail-line">📍 {place.address}</p>}
        {place.note && <p className="date-detail-note">{place.note}</p>}

        {reviewEntries.length > 0 && (
          <div className="date-reviews-box">
            {reviewEntries.map(({ uid, name, review }) => (
              <div key={uid} className={`date-review-item ${uid === myUid ? 'me' : 'partner'}`}>
                <div className="date-review-top">
                  <b>{name}</b>
                  {review.rating != null && <span className="date-review-stars">{'★'.repeat(review.rating)}</span>}
                  {review.revisit && <span className="pill both">{revisitLabel(review.revisit)}</span>}
                </div>
                {review.comment && <p>{review.comment}</p>}
              </div>
            ))}
          </div>
        )}

        <div className="date-detail-actions">
          <a className="btn ghost date-mini-btn" href={navUrl} target="_blank" rel="noreferrer">
            🗺️ Google Maps 導航
          </a>
          {place.sourceUrl && (
            <a className="btn ghost date-mini-btn" href={place.sourceUrl} target="_blank" rel="noreferrer">
              🔗 {detectSourceLabel(place.sourceUrl)}
            </a>
          )}
          <button type="button" className="btn ghost date-mini-btn" onClick={onSchedule}>
            📅 加入約會任務
          </button>
          <button type="button" className="btn ghost date-mini-btn" disabled={!partnerUid} onClick={onShare}>
            💬 分享到聊天室
          </button>
        </div>

        <div className="sheet-actions">
          <button type="button" className="btn ghost" onClick={onEdit}>修改</button>
          <button type="button" className="btn primary" onClick={onVisit}>
            {place.status === 'visited' ? '編輯簡評' : '✓ 標記已去過'}
          </button>
        </div>
      </div>
    </div>
  )
}
