import { useState } from 'react'
import { setPetOutfit } from '../lib/data'
import { haptic } from '../lib/haptics'
import { OUTFITS, petNow, type PetDoc } from '../lib/pet'

const fire = (p: Promise<unknown>) => p.catch((e) => console.error(e))

/** 隻貓（病咗就換原裝＋灰階後備，等病貓圖）。啱啱食完嘢會彈一彈、出飯碗同飄字。 */
function Cat({ pet, size }: { pet: PetDoc; size: number }) {
  const [loadedAt] = useState(Date.now)
  const sick = petNow(pet, Date.now()).sick
  const src = OUTFITS.find((o) => o.id === (sick ? 'base' : pet.outfit))?.src ?? OUTFITS[0].src
  const fed = pet.lastFedAt > loadedAt
  return (
    // key: restart the CSS animations every time someone feeds it.
    <span key={pet.lastFedAt} className={`pet-cat${fed ? ' fed' : ''}${sick ? ' sick' : ''}`} style={{ width: size, height: size }}>
      <img src={src} alt="" width={size} height={size} />
      {fed && (
        <>
          <span className="pet-bowl" aria-hidden="true">🍚</span>
          <span className="pet-float" aria-hidden="true"><b>+飽肚</b><b>+心情</b></span>
        </>
      )}
    </span>
  )
}

/** Home 頂部常駐小貓，撳入寵物頁。 */
export function PetBadge({ pet, onOpen }: { pet: PetDoc | null; onOpen: () => void }) {
  if (!pet) return null
  const now = petNow(pet, Date.now())
  return (
    <button className="pet-badge tap" onClick={() => { haptic('tap'); onOpen() }} aria-label={now.sick ? '寵物病咗，去睇佢' : '去睇寵物'}>
      <Cat pet={pet} size={44} />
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
  const now = pet && petNow(pet, Date.now())
  return (
    <div className="app">
      <header className="topbar">
        <div className="title-row"><h1>寵物</h1></div>
      </header>
      <main className="list pet-page">
        {!pet || !now ? (
          <p className="muted center">載入中…</p>
        ) : (
          <>
            <div className="pet-stage"><Cat pet={pet} size={192} /></div>
            {now.sick && <p className="pet-sick">病咗 🤒 再完成 {now.healLeft} 個任務就會好返</p>}
            <Bar label="飽肚" value={now.fullness} />
            <Bar label="心情" value={now.mood} />
            <h3 className="group">換裝</h3>
            <div className="pet-outfits" role="radiogroup" aria-label="換裝">
              {OUTFITS.map((o) => (
                <button key={o.id} role="radio" aria-checked={pet.outfit === o.id} disabled={now.sick}
                  className={`pet-outfit tap${pet.outfit === o.id ? ' on' : ''}`}
                  onClick={() => { haptic('tap'); fire(setPetOutfit(householdId, o.id)) }}>
                  <img src={o.src} alt="" width={72} height={72} />
                  <span>{o.name}</span>
                </button>
              ))}
            </div>
            {now.sick && <p className="muted small center">病緊唔可以換裝</p>}
          </>
        )}
      </main>
    </div>
  )
}
