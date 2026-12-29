import { PetPortrait } from './Pet'
import type { PetDoc } from '../lib/pet'
import { useState } from 'react'
import { DEFAULT_PET_NAME } from '../lib/pet'
import type { Household } from '../lib/types'
import { SettingsSheet } from './SettingsSheet'
import type { Page } from '../lib/pages'
import { TogetherCard } from './Together'

export function Us({
  household,
  myUid,
  pet,
  petName = DEFAULT_PET_NAME,
  onOpen,
}: {
  household: Household
  myUid: string
  pet?: PetDoc | null
  petName?: string
  onOpen: (page: Page) => void
}) {
  const [settings, setSettings] = useState(false)
  return (
    <div className="app">
      <header className="topbar"><h1>我們</h1></header>
      <TogetherCard household={household} />
      <div className="us-menu">
        <button className="tap" onClick={() => onOpen('albums')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 17l-5-5-9 8" /></svg>
          相簿
        </button>
        <button className="tap" onClick={() => onOpen('trips')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
          行程
        </button>
        <button className="tap" onClick={() => onOpen('shopping')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L20 8H6.2" /><circle cx="9.5" cy="20" r="1.3" /><circle cx="17" cy="20" r="1.3" /></svg>
          購物清單
        </button>
        <button className="tap us-date-places" onClick={() => onOpen('datePlaces')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-5.6-7-11a7 7 0 0 1 14 0c0 5.4-7 11-7 11Z" /><path d="M12 13.1 9.6 10.7a1.7 1.7 0 0 1 2.4-2.4 1.7 1.7 0 0 1 2.4 2.4Z" /></svg>
          想去的約會地方
        </button>
        <button className="tap" onClick={() => onOpen('pet')}>
          {pet ? <PetPortrait pet={pet} /> : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20c0-4 3-7 7-7s7 3 7 7Z" /><path d="M7 13 6 5l4 3h4l4-3-1 8" /></svg>}
          {petName}
        </button>
        <button className="tap" onClick={() => onOpen('games')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="7" width="20" height="11" rx="5" /><path d="M7 10.5v4M5 12.5h4" /><circle cx="15.5" cy="11.5" r="1" /><circle cx="18" cy="14" r="1" /></svg>
          小遊戲
        </button>
        <button className="tap" onClick={() => setSettings(true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/></svg>
          設定
        </button>
      </div>
      {settings && <SettingsSheet household={household} myUid={myUid} onClose={() => setSettings(false)} />}
    </div>
  )
}
