import { useState } from 'react'
import { signOut } from 'firebase/auth'
import { auth } from '../lib/firebase'
import { renameMember, saveLevelTitles } from '../lib/data'
import { DEFAULT_TITLES } from '../lib/points'
import type { Household } from '../lib/types'
import { NotificationSetting } from './NotificationSetting'

export function SettingsSheet({ household, myUid, onClose }: { household: Household; myUid: string; onClose: () => void }) {
  const [name, setName] = useState(household.memberNames[myUid] ?? '')
  const [copied, setCopied] = useState(false)
  const partner = household.members.find((m) => m !== myUid)
  const [titles, setTitles] = useState(() => DEFAULT_TITLES.map((d, i) => household.levelTitles?.[i] || d))
  const [titlesOpen, setTitlesOpen] = useState(false)
  const [titlesSaved, setTitlesSaved] = useState(false)

  async function copy() {
    await navigator.clipboard?.writeText(household.inviteCode)
    setCopied(true)
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <h2>設定</h2>

        <label className="label">你的稱呼</label>
        <div className="row">
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} />
          <button className="btn ghost" disabled={!name.trim()}
            onClick={() => renameMember(household.id, myUid, name)}>儲存</button>
        </div>

        <label className="label">伴侶</label>
        {partner ? (
          <p>{household.memberNames[partner]} 已加入 ✓</p>
        ) : (
          <div className="invite">
            <p className="muted">請伴侶登入後輸入這個邀請碼：</p>
            <button className="invite-code" onClick={copy}>{household.inviteCode}</button>
            <p className="muted small">{copied ? '已複製' : '按一下複製'}</p>
          </div>
        )}

        <NotificationSetting myUid={myUid} />

        <label className="label">等級稱號</label>
        {titlesOpen ? (
          <div className="titles">
            {titles.map((t, i) => (
              <div className="row" key={i}>
                <span className="lv-tag">LV {i + 1}</span>
                <input className="field" value={t} maxLength={20} placeholder={DEFAULT_TITLES[i]}
                  onChange={(e) => { setTitlesSaved(false); setTitles(titles.map((x, j) => (j === i ? e.target.value : x))) }} />
              </div>
            ))}
            <div className="row">
              <button className="btn ghost" onClick={() => { setTitles(DEFAULT_TITLES); setTitlesSaved(false) }}>還原預設</button>
              <button className="btn primary" onClick={() => saveLevelTitles(household.id, titles).then(() => setTitlesSaved(true))}>
                {titlesSaved ? '已儲存 ✓' : '儲存稱號'}
              </button>
            </div>
          </div>
        ) : (
          <button className="btn ghost" onClick={() => setTitlesOpen(true)}>修改 10 個等級稱號</button>
        )}

        <div className="sheet-actions">
          <button className="btn danger" onClick={() => signOut(auth!)}>登出</button>
          <button className="btn primary" onClick={onClose}>完成</button>
        </div>
      </div>
    </div>
  )
}
