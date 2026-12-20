import { useEffect, useRef, useState } from 'react'
import { signOut } from 'firebase/auth'
import { auth } from '../lib/firebase'
import { renameMember } from '../lib/data'
import { appShareUrl, canNativeShare, copyAppLink, shareAppLink } from '../lib/share'
import type { Household } from '../lib/types'
import { NotificationSetting } from './NotificationSetting'
import { CalendarSetting } from './CalendarSetting'

export function SettingsSheet({ household, myUid, onClose }: { household: Household; myUid: string; onClose: () => void }) {
  const [name, setName] = useState(household.memberNames[myUid] ?? '')
  const [copied, setCopied] = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)
  const [shareError, setShareError] = useState('')
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const partner = household.members.find((m) => m !== myUid)
  const canShare = canNativeShare()

  useEffect(() => () => clearTimeout(copyTimer.current), [])

  function markLinkCopied() {
    setLinkCopied(true)
    clearTimeout(copyTimer.current)
    copyTimer.current = setTimeout(() => setLinkCopied(false), 2000)
  }

  async function copy() {
    await navigator.clipboard?.writeText(household.inviteCode)
    setCopied(true)
  }

  async function handleShare() {
    setShareError('')
    const res = await shareAppLink(appShareUrl())
    if (res === 'copied') markLinkCopied()
    else if (res === 'failed') setShareError('未能分享，請手動複製網址。')
  }

  async function handleCopyLink() {
    setShareError('')
    const ok = await copyAppLink(appShareUrl())
    if (ok) markLinkCopied()
    else setShareError('未能複製，請手動複製網址。')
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

        <CalendarSetting />

        <label className="label">分享 App</label>
        <div className="row share-row">
          {canShare && <button type="button" className="btn ghost" onClick={handleShare}>分享連結</button>}
          <button type="button" className="btn ghost" onClick={handleCopyLink}>
            {linkCopied ? '已複製 ✓' : '複製連結'}
          </button>
        </div>
        {shareError && <p className="error small">{shareError}</p>}

        <div className="sheet-actions">
          <button className="btn danger" onClick={() => signOut(auth!)}>登出</button>
          <button className="btn primary" onClick={onClose}>完成</button>
        </div>
        <p className="muted small" style={{ textAlign: 'center', marginTop: 12 }}>版本 {__BUILD__}</p>
      </div>
    </div>
  )
}
