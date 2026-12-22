import { useMemo, useState } from 'react'
import type { User } from 'firebase/auth'
import { dateLabel } from '../lib/calendar'
import { sendMessage } from '../lib/chat'
import { addTask } from '../lib/data'
import {
  DATE_CATEGORIES,
  DATE_REGIONS,
  buildMapsNavUrl,
  buildShareChatText,
  categoryInfo,
  detectSourceLabel,
  filterDatePlaces,
  isMutualWant,
  regionDisplay,
  revisitLabel,
  type DateCategory,
  type DatePlace,
  type DatePlaceInput,
  type DateRegion,
  type DateReview,
  type DateStatus,
} from '../lib/datePlaces'
import {
  addDatePlace,
  deleteDatePlace,
  markDateVisited,
  reopenDateWant,
  toggleDateWant,
  updateDatePlace,
  useDatePlaces,
} from '../lib/datePlacesDb'
import { haptic } from '../lib/haptics'
import { notifyChat, notifyPartner } from '../lib/push'
import type { Household, TaskInput } from '../lib/types'
import { DatePlaceDetailSheet, RandomDrawSheet, ScheduleDateSheet, VisitCheckInSheet } from './DatePlaceModals'
import { DatePlaceSheet, type MapsAdapter } from './DatePlaceSheet'

const fire = (p: Promise<unknown>) => p.catch((e) => console.error(e))

export interface DatePlacesStore {
  places: DatePlace[] | null
  add: (input: DatePlaceInput) => Promise<unknown>
  update: (id: string, input: DatePlaceInput) => Promise<unknown>
  toggleWant: (id: string, want: boolean) => Promise<unknown>
  markVisited: (id: string, visitedDate: string, review: Partial<DateReview> | null) => Promise<unknown>
  reopenWant: (id: string) => Promise<unknown>
  remove: (id: string) => Promise<unknown>
  scheduleTask: (input: TaskInput) => Promise<unknown>
  shareChat: (text: string) => Promise<unknown>
}

interface Props {
  user: User
  household: Household
  onOpenCalendar?: () => void
  onOpenChat?: () => void
  /** 可選外部資料源（供測試或本機預覽注入）；預設使用 Firestore。 */
  store?: DatePlacesStore
  /** 可選 Google Maps 載入器（預設使用環境變數設定）。 */
  maps?: MapsAdapter
}

export function DatePlaces({ user, household, onOpenCalendar, onOpenChat, store, maps }: Props) {
  const hid = household.id
  const me = user.uid
  const livePlaces = useDatePlaces(store ? '' : hid)
  const places = store ? store.places : livePlaces

  const partnerUid = household.members.find((m) => m !== me)
  const myName = household.memberNames[me] ?? '我'
  const partnerName = partnerUid ? household.memberNames[partnerUid] ?? '對方' : ''

  const [status, setStatus] = useState<DateStatus>('want')
  const [category, setCategory] = useState<DateCategory | 'all'>('all')
  const [region, setRegion] = useState<DateRegion | 'all'>('all')
  const [mutualOnly, setMutualOnly] = useState(false)

  const [editing, setEditing] = useState<DatePlace | 'new' | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [visitingId, setVisitingId] = useState<string | null>(null)
  const [scheduling, setScheduling] = useState<DatePlace | null>(null)
  const [drawing, setDrawing] = useState(false)
  const [toast, setToast] = useState<{ text: string; action?: 'calendar' | 'chat' } | null>(null)

  const actions: Omit<DatePlacesStore, 'places'> = store ?? {
    add: (input) => addDatePlace(hid, me, input),
    update: (id, input) => updateDatePlace(hid, id, input),
    toggleWant: (id, want) => toggleDateWant(hid, id, me, want),
    markVisited: (id, visitedDate, review) => markDateVisited(hid, id, me, visitedDate, review),
    reopenWant: (id) => reopenDateWant(hid, id),
    remove: (id) => deleteDatePlace(hid, id),
    scheduleTask: (input) => addTask(hid, me, input).then((ref) => notifyPartner(hid, ref.id, 'created')),
    shareChat: (text) => sendMessage(hid, me, text, null).then((ref) => notifyChat(hid, ref.id)),
  }

  const all = useMemo(() => places ?? [], [places])
  const wantCountTotal = all.filter((p) => p.status === 'want').length
  const visitedCountTotal = all.filter((p) => p.status === 'visited').length
  const mutualCount = all.filter((p) => p.status === status && isMutualWant(p, household.members)).length

  const visible = useMemo(
    () => filterDatePlaces(all, { status, category, region, mutualOnly }, household.members),
    [all, status, category, region, mutualOnly, household.members],
  )

  const detailPlace = detailId ? all.find((p) => p.id === detailId) ?? null : null
  const visitingPlace = visitingId ? all.find((p) => p.id === visitingId) ?? null : null

  function showToast(text: string, action?: 'calendar' | 'chat') {
    setToast({ text, action })
  }

  function handleSave(input: DatePlaceInput) {
    haptic('success')
    if (editing === 'new') {
      fire(actions.add(input))
      showToast(`已加入「${input.name}」`)
    } else if (editing) {
      fire(actions.update(editing.id, input))
      showToast(`已更新「${input.name}」`)
    }
    setEditing(null)
  }

  function handleToggleWant(p: DatePlace) {
    const next = !(p.wants?.[me] === true)
    haptic(next ? 'success' : 'tap')
    fire(actions.toggleWant(p.id, next))
  }

  function handleSaveVisit(p: DatePlace, visitedDate: string, review: Partial<DateReview> | null) {
    haptic('success')
    fire(actions.markVisited(p.id, visitedDate, review))
    setVisitingId(null)
    showToast(`已打卡「${p.name}」`)
  }

  function handleReopenWant(p: DatePlace) {
    haptic('tap')
    fire(actions.reopenWant(p.id))
    setVisitingId(null)
    showToast(`已移回想去清單`)
  }

  function handleScheduleConfirm(input: TaskInput) {
    haptic('success')
    fire(actions.scheduleTask(input))
    setScheduling(null)
    setDrawing(false)
    showToast('已加入共享日曆', 'calendar')
  }

  function handleShareChat(place: DatePlace, fromDraw = false) {
    if (!partnerUid) return
    haptic('success')
    const text = buildShareChatText(place, { fromDraw })
    fire(actions.shareChat(text))
    setDrawing(false)
    showToast(`已分享「${place.name}」到聊天室`, 'chat')
  }

  const hasFilters = category !== 'all' || region !== 'all' || mutualOnly

  return (
    <div className="app date-page">
      <header className="topbar">
        <h1>想去的約會地方</h1>
        <button className="icon-btn add tap" onClick={() => { haptic('tap'); setEditing('new') }} aria-label="新增約會地方">
          ＋
        </button>
      </header>

      {toast && (
        <div className="date-toast" role="status">
          <span>{toast.text}</span>
          <div className="date-toast-actions">
            {toast.action === 'calendar' && onOpenCalendar && (
              <button type="button" className="link" onClick={onOpenCalendar}>去日曆睇</button>
            )}
            {toast.action === 'chat' && onOpenChat && (
              <button type="button" className="link" onClick={onOpenChat}>去聊天室</button>
            )}
            <button type="button" className="date-toast-close" onClick={() => setToast(null)} aria-label="關閉提示">✕</button>
          </div>
        </div>
      )}

      <nav className="tabs">
        <button
          type="button"
          className={status === 'want' ? 'on' : ''}
          aria-pressed={status === 'want'}
          onClick={() => { haptic('tap'); setStatus('want') }}
        >
          想去{wantCountTotal > 0 ? ` (${wantCountTotal})` : ''}
        </button>
        <button
          type="button"
          className={status === 'visited' ? 'on' : ''}
          aria-pressed={status === 'visited'}
          onClick={() => { haptic('tap'); setStatus('visited'); setMutualOnly(false) }}
        >
          已去過{visitedCountTotal > 0 ? ` (${visitedCountTotal})` : ''}
        </button>
      </nav>

      {status === 'want' && wantCountTotal > 0 && (
        <div className="date-draw-bar">
          <button type="button" className="date-draw-trigger tap" onClick={() => { haptic('tap'); setDrawing(true) }}>
            <span>🎲 今日去邊度？</span>
            <span className="date-draw-go">抽籤 ›</span>
          </button>
        </div>
      )}

      <div className="chips filter date-filter-row" aria-label="分類與心心篩選">
        {status === 'want' && household.members.length >= 2 && (
          <button
            type="button"
            className={`chip date-chip-mutual ${mutualOnly ? 'on' : ''}`}
            onClick={() => { haptic('tap'); setMutualOnly((v) => !v) }}
          >
            ❤️❤️ 都想去{mutualCount > 0 ? ` ${mutualCount}` : ''}
          </button>
        )}
        <button
          type="button"
          className={`chip ${category === 'all' ? 'on' : ''}`}
          onClick={() => { haptic('tap'); setCategory('all') }}
        >
          全部分類
        </button>
        {DATE_CATEGORIES.map((c) => (
          <button
            type="button"
            key={c.id}
            className={`chip ${category === c.id ? 'on' : ''}`}
            onClick={() => { haptic('tap'); setCategory(c.id) }}
          >
            {c.emoji} {c.label}
          </button>
        ))}
      </div>

      <div className="chips filter date-region-row" aria-label="地區篩選">
        <button
          type="button"
          className={`chip ${region === 'all' ? 'on' : ''}`}
          onClick={() => { haptic('tap'); setRegion('all') }}
        >
          全部地區
        </button>
        {DATE_REGIONS.map((r) => (
          <button
            type="button"
            key={r.id}
            className={`chip ${region === r.id ? 'on' : ''}`}
            onClick={() => { haptic('tap'); setRegion(r.id) }}
          >
            {r.label}
          </button>
        ))}
      </div>

      <main className="list">
        {places === null ? (
          <p role="status" className="muted center loading">載入中…</p>
        ) : visible.length === 0 ? (
          <div className="empty date-empty">
            <p>{hasFilters ? '未有符合篩選條件嘅地方' : status === 'want' ? '未有想去嘅地方' : '未有已去過嘅打卡'}</p>
            {hasFilters ? (
              <button
                type="button"
                className="link"
                onClick={() => { setCategory('all'); setRegion('all'); setMutualOnly(false) }}
              >
                重設篩選
              </button>
            ) : status === 'want' ? (
              <button type="button" className="btn primary date-empty-btn" onClick={() => setEditing('new')}>
                ＋ 加入第一個約會地方
              </button>
            ) : null}
          </div>
        ) : (
          <ul className="date-list">
            {visible.map((p) => {
              const cat = categoryInfo(p.category)
              const myWant = p.wants?.[me] === true
              const partnerWant = partnerUid ? p.wants?.[partnerUid] === true : false
              const mutual = isMutualWant(p, household.members)
              const navUrl = buildMapsNavUrl(p)
              const reviewEntries = household.members
                .map((uid) => ({ uid, name: household.memberNames[uid] ?? '成員', review: p.reviews?.[uid] }))
                .filter((e): e is { uid: string; name: string; review: DateReview } =>
                  Boolean(e.review && (e.review.rating != null || e.review.revisit != null || e.review.comment)),
                )

              return (
                <li key={p.id} className={`date-card ${mutual && p.status === 'want' ? 'mutual' : ''}`}>
                  <div className="date-card-top">
                    <button
                      type="button"
                      className="date-card-main tap"
                      onClick={() => { haptic('tap'); setDetailId(p.id) }}
                    >
                      <span className="date-card-title">
                        <span aria-hidden="true">{cat.emoji}</span>
                        <span>{p.name}</span>
                      </span>
                      <span className="date-meta-row">
                        <span className="pill both">{regionDisplay(p)}</span>
                        {p.status === 'want' && mutual && <span className="pill partner">❤️❤️ 都想去</span>}
                        {p.status === 'want' && !mutual && myWant && <span className="pill me">❤️ {myName}</span>}
                        {p.status === 'want' && !mutual && partnerWant && <span className="pill partner">❤️ {partnerName}</span>}
                        {p.status === 'visited' && p.visitedDate && (
                          <span className="pill me">✓ {dateLabel(p.visitedDate)}</span>
                        )}
                      </span>
                    </button>

                    <button
                      type="button"
                      className={`date-heart-btn tap ${myWant ? 'on' : ''}`}
                      aria-label={myWant ? `取消「${p.name}」想去心心` : `點亮「${p.name}」想去心心`}
                      aria-pressed={myWant}
                      onClick={() => handleToggleWant(p)}
                    >
                      {myWant ? '❤️' : '♡'}
                    </button>
                  </div>

                  {p.address && <p className="date-card-addr">📍 {p.address}</p>}
                  {p.note && <p className="date-card-note">{p.note}</p>}

                  {p.status === 'visited' && reviewEntries.length > 0 && (
                    <div className="date-card-reviews">
                      {reviewEntries.map(({ uid, name, review }) => (
                        <div key={uid} className="date-card-review-line">
                          <b>{name}</b>
                          {review.rating != null && <span className="date-review-stars">{'★'.repeat(review.rating)}</span>}
                          {review.revisit && <span className="date-revisit-tag">{revisitLabel(review.revisit)}</span>}
                          {review.comment && <span className="date-review-text">{review.comment}</span>}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="date-card-actions">
                    <a className="date-act tap" href={navUrl} target="_blank" rel="noreferrer">
                      導航 ↗
                    </a>
                    {p.sourceUrl && (
                      <a className="date-act tap" href={p.sourceUrl} target="_blank" rel="noreferrer">
                        {detectSourceLabel(p.sourceUrl)}
                      </a>
                    )}
                    {p.status === 'want' ? (
                      <>
                        <button type="button" className="date-act tap" onClick={() => { haptic('tap'); setScheduling(p) }}>
                          📅 約時間
                        </button>
                        <button
                          type="button"
                          className="date-act tap"
                          disabled={!partnerUid}
                          onClick={() => handleShareChat(p, false)}
                        >
                          💬 分享
                        </button>
                        <button
                          type="button"
                          className="date-act accent tap"
                          onClick={() => { haptic('tap'); setVisitingId(p.id) }}
                        >
                          ✓ 去過了
                        </button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="date-act tap" onClick={() => { haptic('tap'); setVisitingId(p.id) }}>
                          ✎ 簡評
                        </button>
                        <button
                          type="button"
                          className="date-act tap"
                          disabled={!partnerUid}
                          onClick={() => handleShareChat(p, false)}
                        >
                          💬 分享
                        </button>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </main>

      {editing && (
        <DatePlaceSheet
          place={editing === 'new' ? null : editing}
          maps={maps}
          onSave={handleSave}
          onClose={() => setEditing(null)}
          onDelete={
            editing !== 'new'
              ? () => {
                  haptic('tap')
                  const id = editing.id
                  fire(actions.remove(id))
                  setEditing(null)
                  if (detailId === id) setDetailId(null)
                  showToast('已刪除地點')
                }
              : undefined
          }
        />
      )}

      {detailPlace && (
        <DatePlaceDetailSheet
          place={detailPlace}
          household={household}
          myUid={me}
          onToggleWant={() => handleToggleWant(detailPlace)}
          onEdit={() => { setDetailId(null); setEditing(detailPlace) }}
          onVisit={() => { setDetailId(null); setVisitingId(detailPlace.id) }}
          onSchedule={() => { setDetailId(null); setScheduling(detailPlace) }}
          onShare={() => { setDetailId(null); handleShareChat(detailPlace, false) }}
          onClose={() => setDetailId(null)}
        />
      )}

      {visitingPlace && (
        <VisitCheckInSheet
          place={visitingPlace}
          household={household}
          myUid={me}
          onSave={(date, review) => handleSaveVisit(visitingPlace, date, review)}
          onReopenWant={() => handleReopenWant(visitingPlace)}
          onClose={() => setVisitingId(null)}
        />
      )}

      {scheduling && (
        <ScheduleDateSheet
          place={scheduling}
          onConfirm={handleScheduleConfirm}
          onClose={() => setScheduling(null)}
        />
      )}

      {drawing && (
        <RandomDrawSheet
          places={all}
          members={household.members}
          hasPartner={!!partnerUid}
          onClose={() => setDrawing(false)}
          onSchedule={(p) => { setDrawing(false); setScheduling(p) }}
          onShare={(p, fromDraw) => handleShareChat(p, fromDraw)}
        />
      )}
    </div>
  )
}
