import { useState } from 'react'
import type { User } from 'firebase/auth'
import { addTrip, deleteTrip, updateTrip, useTrips } from '../lib/trips'
import { dateLabel } from '../lib/calendar'
import type { Household, Trip, TripInput } from '../lib/types'
import { TripSheet } from './TripSheet'
import { TripView } from './TripView'

const fire = (p: Promise<unknown>) => p.catch((e) => console.error(e))

export function Trips({ user, household }: { user: User; household: Household }) {
  const hid = household.id
  const trips = useTrips(hid)
  const [openId, setOpenId] = useState<string | null>(null)
  /** null = 冇 sheet；'new' = 新增；Trip = 修改。 */
  const [editing, setEditing] = useState<Trip | 'new' | null>(null)
  const open = trips?.find((t) => t.id === openId) ?? null
  const sheetTrip = editing === 'new' ? null : editing

  function save(input: TripInput) {
    if (sheetTrip) fire(updateTrip(hid, sheetTrip, input))
    else fire(addTrip(hid, user.uid, input))
    setEditing(null)
  }

  return (
    <div className="app">
      {open ? (
        <TripView hid={hid} trip={open} onBack={() => setOpenId(null)} onEdit={() => setEditing(open)} />
      ) : (
        <>
          <header className="topbar">
            <h1>行程</h1>
            <button className="icon-btn add" onClick={() => setEditing('new')} aria-label="新增行程">＋</button>
          </header>
          <main className="list">
            {trips === null ? (
              <p role="status" className="muted center loading">載入中…</p>
            ) : trips.length === 0 ? (
              <div className="empty trips-empty"><p>還未有行程。</p></div>
            ) : (
              trips.map((t) => (
                <button key={t.id} className="task trip-card" onClick={() => setOpenId(t.id)}>
                  <span className="task-body">
                    <span className="task-title">{t.name}</span>
                    <span className="muted small">{dateLabel(t.startDate)} – {dateLabel(t.endDate)}</span>
                  </span>
                </button>
              ))
            )}
          </main>
        </>
      )}

      {editing && (
        <TripSheet
          trip={sheetTrip}
          onSave={save}
          onClose={() => setEditing(null)}
          onDelete={sheetTrip ? () => { fire(deleteTrip(hid, sheetTrip.id)); setOpenId(null); setEditing(null) } : undefined}
        />
      )}
    </div>
  )
}
