import { useEffect, useState, type FormEvent } from 'react'
import { feedSnack, patPet, setPetId, setPetName, setPetOutfit } from '../lib/data'
import { haptic } from '../lib/haptics'
import {
  DEFAULT_PET_NAME,
  FEED_GAINS,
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

const fire = (p: Promise<unknown>) => p.catch((e) => console.error(e))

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

/** 隻貓（病咗就換病貓圖：同一畫布、腳底同高，切換唔跳位）。啱啱食完嘢／摸完頭會彈一彈、出飯碗或愛心同飄字。 */
function Cat({ pet, size, now }: { pet: PetDoc; size: number; now: number }) {
  const [initialFedAt] = useState(() => pet.lastFedAt)
  const sick = petNow(pet, now).sick
  const src = petSpriteSrc(pet, sick)
  const fed = pet.lastFedAt !== initialFedAt
  const isPat = pet.lastPetAt !== undefined && pet.lastPetAt === pet.lastFedAt
  const isSnack = !isPat && pet.lastSnackAt !== undefined && pet.lastSnackAt === pet.lastFedAt
  return (
    // key: restart the CSS animations every time someone feeds or pats it.
    <span key={pet.lastFedAt} className={`pet-cat${fed ? ' fed' : ''}`} style={{ width: size, height: size }}>
      <img src={src} alt="" width={size} height={size} />
      {fed && (
        isPat ? (
          <>
            <span className="pet-heart" aria-hidden="true">❤️</span>
            <span className="pet-float" aria-hidden="true"><b>+{FEED_GAINS.pat.mood} 心情</b></span>
          </>
        ) : (
          <>
            <span className="pet-bowl" aria-hidden="true">🍚</span>
            <span className="pet-float" aria-hidden="true">
              {isSnack ? (
                <><b>+{FEED_GAINS.snack.fullness} 飽肚</b><b>+{FEED_GAINS.snack.mood} 心情</b></>
              ) : (
                <><b>+飽肚</b><b>+心情</b></>
              )}
            </span>
          </>
        )
      )}
    </span>
  )
}

/** Home 頂部常駐小貓，撳入寵物頁。 */
export function PetBadge({ pet, onOpen }: { pet: PetDoc | null; onOpen: () => void }) {
  const [nowMs] = useClock(60_000)
  if (!pet) return null
  const status = petNow(pet, nowMs)
  const name = petDisplayName(pet)
  return (
    <button className="pet-badge tap" onClick={() => { haptic('tap'); onOpen() }} aria-label={status.sick ? `${name}病咗，去睇佢` : `去睇${name}`}>
      <Cat pet={pet} size={44} now={nowMs} />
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

  const status = pet && petNow(pet, nowMs)
  const snackCd = snackCooldownRemaining(pet, nowMs)
  const patCd = patCooldownRemaining(pet, nowMs)
  const snackReady = snackCd === 0
  const patReady = patCd === 0
  const displayName = petDisplayName(pet)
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
    fire(setPetName(householdId, draft))
    setRenaming(false)
  }

  function onSnack() {
    if (!snackReady || busy) return
    haptic('success')
    setBusy('snack')
    setNowMs(Date.now())
    void feedSnack(householdId).finally(() => setBusy(null))
  }

  function onPat() {
    if (!patReady || busy) return
    haptic('success')
    setBusy('pat')
    setNowMs(Date.now())
    void patPet(householdId).finally(() => setBusy(null))
  }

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
              <button type="button" className="pet-rename-btn tap" onClick={startRename} aria-label="改寵物名">
                改名
              </button>
            )}
          </div>
        )}
      </header>
      <main className="list pet-page">
        {!pet || !status ? (
          <p className="muted center">載入中…</p>
        ) : (
          <>
            <div className="pet-stage"><Cat pet={pet} size={192} now={nowMs} /></div>
            {status.sick && <p className="pet-sick">病咗 🤒 再照護 {status.healLeft} 次就會好返</p>}
            <Bar label="飽肚" value={status.fullness} />
            <Bar label="心情" value={status.mood} />
            <div className="pet-actions">
              <button
                type="button"
                className="pet-action tap"
                disabled={!snackReady || busy !== null}
                onClick={onSnack}
              >
                <span>🍚 餵小食</span>
                {!snackReady && <span className="pet-action-cd">{formatCooldown(snackCd)}</span>}
              </button>
              <button
                type="button"
                className="pet-action pat tap"
                disabled={!patReady || busy !== null}
                onClick={onPat}
              >
                <span>❤️ 摸摸頭</span>
                {!patReady && <span className="pet-action-cd">{formatCooldown(patCd)}</span>}
              </button>
            </div>
            <h3 className="group">寵物形象</h3>
            <div className="pet-species" role="radiogroup" aria-label="寵物形象">
              {PETS.map((sp) => (
                <button key={sp.id} role="radio" aria-checked={speciesId === sp.id}
                  className={`pet-outfit tap${speciesId === sp.id ? ' on' : ''}`}
                  onClick={() => { haptic('tap'); fire(setPetId(householdId, sp.id)) }}>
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
                  onClick={() => { haptic('tap'); fire(setPetOutfit(householdId, o.id)) }}>
                  <img src={o.src} alt="" width={72} height={72} />
                  <span>{o.name}</span>
                </button>
              ))}
            </div>
            {status.sick && <p className="muted small center">病緊唔可以換裝</p>}
          </>
        )}
      </main>
    </div>
  )
}
