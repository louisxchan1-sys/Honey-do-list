import { PetRoom } from './PetRoom'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { feedSnack, patPet, setPetId, setPetName, setPetOutfit } from '../lib/data'
import { haptic } from '../lib/haptics'
import {
  DEFAULT_PET_NAME,
  MAX_PET_NAME_LEN,
  PETS,
  formatCooldown,
  patCooldownRemaining,
  petDisplayName,
  petNow,
  petOutfits,
  petSpriteSrc,
  resolvePetId,
  snackCooldownRemaining,
  type PetDoc,
} from '../lib/pet'
import { fire } from '../lib/toast'

function useClock(intervalMs = 30_000) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const timer = setInterval(tick, intervalMs)
    const onVis = () => { if (document.visibilityState === 'visible') tick() }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [intervalMs])
  return [now, setNow] as const
}

/** 隻貓（生病時換病貓圖：同一畫布、腳底同高，切換不跳位）。餵食或摸頭後彈跳並顯示飯碗／愛心。 */
function Cat({ pet, size, now }: { pet: PetDoc; size: number | string; now: number }) {
  const [initialFedAt] = useState(() => pet.lastFedAt)
  const sick = petNow(pet, now).sick
  const src = petSpriteSrc(pet, sick)
  const fed = pet.lastFedAt !== initialFedAt
  const isPat = pet.lastPetAt !== undefined && pet.lastPetAt === pet.lastFedAt
  return (
    <span key={pet.lastFedAt} className={`pet-cat${fed ? ' fed' : ''}`} style={{ width: size, height: size }}>
      <img src={src} alt="" width={size} height={size} />
      {fed && <span className={isPat ? 'pet-heart' : 'pet-bowl'} aria-hidden="true">{isPat ? '❤️' : '🍚'}</span>}
    </span>
  )
}

export function PetPortrait({ pet }: { pet: PetDoc }) {
  const [now] = useClock(60_000)
  return <img className="pet-portrait" src={petSpriteSrc(pet, petNow(pet, now).sick)} alt="" />
}

/** 首頁合照卡右邊常駐小貓，按此進入寵物頁。 */
export function PetBadge({ pet, onOpen }: { pet: PetDoc | null; onOpen: () => void }) {
  const [nowMs] = useClock(60_000)
  if (!pet) return null
  const status = petNow(pet, nowMs)
  const name = petDisplayName(pet)
  return (
    <button className="pet-badge tap" onClick={() => { haptic('tap'); onOpen() }} aria-label={status.sick ? `${name}生病了，去探望牠` : `去探望${name}`}>
      <Cat pet={pet} size="100%" now={nowMs} />
    </button>
  )
}

function Bar({ label, value }: { label: string; value: number }) {
  const v = Math.round(value)
  return (
    <div className="pet-bar">
      <span>{label}</span>
      <span className="pet-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={v}>
        <span className={`pet-fill${v <= 20 ? ' low' : ''}`} style={{ width: `${v}%` }} />
      </span>
      <b>{v}</b>
    </div>
  )
}

export function PetPage({ householdId, pet }: { householdId: string; pet: PetDoc | null }) {
  const [nowMs, setNowMs] = useClock(30_000)
  const [busy, setBusy] = useState<'snack' | 'pat' | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [draft, setDraft] = useState('')
  const [hintMsg, setHintMsg] = useState('')

  const status = pet && petNow(pet, nowMs)
  const snackCd = snackCooldownRemaining(pet, nowMs)
  const patCd = patCooldownRemaining(pet, nowMs)
  const snackReady = snackCd === 0
  const patReady = patCd === 0
  const displayName = petDisplayName(pet)
  const isUnnamed = !pet?.name?.trim()
  const speciesId = resolvePetId(pet?.petId)
  const outfits = petOutfits(speciesId)

  function startRename() {
    haptic('tap')
    setDraft(pet?.name ?? '')
    setRenaming(true)
  }

  function saveRename(e: FormEvent) {
    e.preventDefault()
    haptic('tap')
    fire(setPetName(householdId, draft), '未能更改寵物名字，請稍後再試。')
    setRenaming(false)
  }

  const pending = useRef(false)
  const [eating, setEating] = useState(false)
  const [happy, setHappy] = useState(false)
  const [recovered, setRecovered] = useState(false)

  useEffect(() => {
    if (!eating) return
    const timer = setTimeout(() => setEating(false), 2150)
    return () => clearTimeout(timer)
  }, [eating])
  useEffect(() => {
    if (!happy) return
    const timer = setTimeout(() => setHappy(false), 1750)
    return () => clearTimeout(timer)
  }, [happy])
  useEffect(() => {
    if (!hintMsg) return
    const timer = setTimeout(() => setHintMsg(''), 2400)
    return () => clearTimeout(timer)
  }, [hintMsg])

  async function care(action: 'snack' | 'pat') {
    if (pending.current) return
    pending.current = true
    setBusy(action)
    setHintMsg('')
    const snack = action === 'snack'
    try {
      const outcome = await (snack ? feedSnack : patPet)(householdId)
      if (outcome === 'ok') {
        setRecovered(!!status?.sick && status.healLeft === 1)
        if (snack) setEating(true)
        else setHappy(true)
        haptic('success')
      } else if (outcome === 'cooldown') {
        setHintMsg(snack ? '剛吃過小食，休息一會再餵吧！' : '剛摸過頭，等一會再來輕撫吧！')
      } else {
        setHintMsg('未能完成互動，請稍後再試。')
      }
    } catch {
      setHintMsg('未能完成互動，請稍後再試。')
    } finally {
      pending.current = false
      setNowMs(Date.now())
      setBusy(null)
    }
  }

  const canSnack = snackReady && !busy && !eating
  const onSnack = canSnack ? () => care('snack') : undefined
  const canPat = patReady && !busy && !happy
  const onPat = canPat ? () => care('pat') : undefined

  return (
    <div className="app">
      <header className="topbar">
        {renaming ? (
          <form className="pet-rename-form" onSubmit={saveRename}>
            <input
              className="field"
              type="text"
              value={draft}
              maxLength={MAX_PET_NAME_LEN}
              placeholder={DEFAULT_PET_NAME}
              aria-label="寵物名字"
              autoFocus
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') setRenaming(false) }}
            />
            <button type="submit" className="btn primary">儲存</button>
            <button type="button" className="btn ghost" onClick={() => setRenaming(false)}>取消</button>
          </form>
        ) : (
          <div className="title-row pet-title-row">
            <h1>{displayName}</h1>
            {pet && (
              <button type="button" className="pet-rename-btn tap" onClick={startRename} aria-label="更改寵物名字">
                {isUnnamed ? '幫貓咪改名' : '改名'}
              </button>
            )}
          </div>
        )}
      </header>
      <main className="list pet-page">
        {!pet || !status ? (
          <p role="status" className="muted center loading">載入中…</p>
        ) : (
          <>
            <section className="pet-card" aria-label={displayName}>
              <PetRoom
                src={petSpriteSrc(pet, status.sick)}
                sick={status.sick}
                eating={eating}
                happy={happy}
                snack={onSnack}
                pat={onPat}
                onLockedSnack={() => { haptic('tap'); setHintMsg(`小食冷卻中，尚餘 ${formatCooldown(snackCd)}`) }}
                onLockedPat={() => { haptic('tap'); setHintMsg(`摸摸頭冷卻中，尚餘 ${formatCooldown(patCd)}`) }}
              />
              <div className="pet-response" role="status">
                {hintMsg && <span className="pet-hint-text">{hintMsg}</span>}
                {eating && <span>好味呀！</span>}
                {happy && <span>呼嚕嚕…</span>}
                {recovered && !status.sick && (eating || happy) && <span>康復了！</span>}
              </div>
              {status.sick && <p className="pet-sick" role="status">生病了 🤒 再照護 {status.healLeft} 次就會康復</p>}
              <Bar label="飽肚" value={status.fullness} />
              <Bar label="心情" value={status.mood} />
              <div className="pet-actions">
                <button
                  type="button"
                  className={`pet-action tap${!snackReady ? ' cooldown' : ''}`}
                  disabled={!canSnack}
                  onClick={onSnack}
                >
                  <span>{busy === 'snack' ? '餵食中…' : '🍚 餵小食'}</span>
                  {!snackReady && <span className="pet-action-cd">⏳ 尚餘 {formatCooldown(snackCd)}</span>}
                </button>
                <button
                  type="button"
                  className={`pet-action pat tap${!patReady ? ' cooldown' : ''}`}
                  disabled={!canPat}
                  onClick={onPat}
                >
                  <span>{busy === 'pat' ? '輕撫中…' : '❤️ 摸摸頭'}</span>
                  {!patReady && <span className="pet-action-cd">⏳ 尚餘 {formatCooldown(patCd)}</span>}
                </button>
              </div>
            </section>
            <h3 className="group">寵物形象</h3>
            <div className="pet-species" role="radiogroup" aria-label="寵物形象">
              {PETS.map((sp) => (
                <button key={sp.id} role="radio" aria-checked={speciesId === sp.id}
                  className={`pet-outfit tap${speciesId === sp.id ? ' on' : ''}`}
                  onClick={() => { haptic('tap'); fire(setPetId(householdId, sp.id), '未能切換寵物形象。') }}>
                  <img src={sp.outfits.base} alt="" width={72} height={72} />
                  <span>{sp.label}</span>
                </button>
              ))}
            </div>
            <h3 className="group">換裝</h3>
            <div className="pet-outfits" role="radiogroup" aria-label="換裝">
              {outfits.map((o) => (
                <button key={o.id} role="radio" aria-checked={pet.outfit === o.id} disabled={status.sick}
                  className={`pet-outfit tap${pet.outfit === o.id ? ' on' : ''}`}
                  onClick={() => { haptic('tap'); fire(setPetOutfit(householdId, o.id), '未能更換服裝。') }}>
                  <img src={o.src} alt="" width={72} height={72} />
                  <span>{o.name}</span>
                </button>
              ))}
            </div>
            {status.sick && <p className="muted small center">生病期間暫時無法換裝</p>}
          </>
        )}
      </main>
    </div>
  )
}
