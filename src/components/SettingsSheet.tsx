import { useEffect, useRef, useState } from 'react'
import { signOut } from 'firebase/auth'
import { auth } from '../lib/firebase'
import { leaveEmptyHousehold, renameMember } from '../lib/data'
import { disablePush } from '../lib/push'
import { appShareUrl, canNativeShare, copyAppLink, shareAppLink } from '../lib/share'
import { showToast } from '../lib/toast'
import { useEscape } from '../lib/useEscape'
import type { Household } from '../lib/types'
import { NotificationSetting } from './NotificationSetting'
import { CalendarSetting } from './CalendarSetting'

export function SettingsSheet({ household, myUid, onClose }: { household: Household; myUid: string; onClose: () => void }) {
  const currentName = household.memberNames[myUid] ?? ''
  const [name, setName] = useState(currentName)
  const [savingName, setSavingName] = useState(false)
  const [savedName, setSavedName] = useState(false)
  const [copied, setCopied] = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)
  const [shareError, setShareError] = useState('')
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const inviteTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const savedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const partner = household.members.find((m) => m !== myUid)
  const canShare = canNativeShare()

  useEscape(onClose)

  useEffect(() => () => {
    clearTimeout(copyTimer.current)
    clearTimeout(inviteTimer.current)
    clearTimeout(savedTimer.current)
  }, [])

  function markLinkCopied() {
    setLinkCopied(true)
    clearTimeout(copyTimer.current)
    copyTimer.current = setTimeout(() => setLinkCopied(false), 2000)
  }

  async function saveName() {
    const trimmed = name.trim()
    if (!trimmed || trimmed === currentName.trim()) return
    setSavingName(true)
    try {
      await renameMember(household.id, myUid, trimmed)
      setSavedName(true)
      clearTimeout(savedTimer.current)
      savedTimer.current = setTimeout(() => setSavedName(false), 2000)
    } catch (e) {
      console.error(e)
      showToast('儲存稱呼失敗，請稍後再試。', { tone: 'error' })
    } finally {
      setSavingName(false)
    }
  }

  async function copyInvite() {
    try {
      if (!navigator.clipboard) throw new Error('clipboard unavailable')
      await navigator.clipboard.writeText(household.inviteCode)
      setCopied(true)
      clearTimeout(inviteTimer.current)
      inviteTimer.current = setTimeout(() => setCopied(false), 2000)
    } catch {
      showToast('未能自動複製，請手動抄下邀請碼。', { tone: 'error' })
    }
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

  async function handleLeaveEmpty() {
    if (!confirmLeave) return setConfirmLeave(true)
    setLeaving(true)
    try {
      await leaveEmptyHousehold(myUid, household)
      onClose()
      showToast('已離開空家，可重新輸入邀請碼加入伴侶。', { tone: 'info' })
    } catch (e) {
      console.error(e)
      showToast('離開失敗，請稍後再試。', { tone: 'error' })
    } finally {
      setLeaving(false)
      setConfirmLeave(false)
    }
  }

  async function handleSignOut() {
    if (!confirmLogout) return setConfirmLogout(true)
    setLoggingOut(true)
    try {
      await disablePush(myUid).catch(() => {})
      await signOut(auth!)
    } catch (e) {
      console.error(e)
      showToast('登出失敗，請稍後再試。', { tone: 'error' })
      setLoggingOut(false)
    }
  }

  const nameChanged = Boolean(name.trim()) && name.trim() !== currentName.trim()

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="設定" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <h2>設定</h2>

        <label className="label" htmlFor="setting-member-name">你的稱呼</label>
        <div className="row">
          <input id="setting-member-name" className="field" value={name} onChange={(e) => { setName(e.target.value); setSavedName(false) }} maxLength={20} />
          <button className="btn ghost" disabled={!nameChanged || savingName} onClick={saveName}>
            {savingName ? '…' : savedName ? '已儲存 ✓' : '儲存'}
          </button>
        </div>

        <label className="label">伴侶</label>
        {partner ? (
          <p>{household.memberNames[partner]} 已加入 ✓</p>
        ) : (
          <div className="invite">
            <p className="muted">請伴侶登入後輸入這個邀請碼：</p>
            <button type="button" className="invite-code" onClick={copyInvite}>{household.inviteCode}</button>
            <p className="muted small">{copied ? '已複製 ✓' : '按一下複製'}</p>
            <button type="button" className="link danger-link" disabled={leaving} onClick={handleLeaveEmpty}>
              {confirmLeave ? '確定刪除這個空家並重新配對？' : '誤建空家？離開並改用邀請碼'}
            </button>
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
          <button className="btn primary" onClick={onClose}>完成</button>
        </div>
        <div className="settings-footer">
          <button type="button" className="link danger-link" disabled={loggingOut} onClick={handleSignOut}>
            {loggingOut ? '登出中…' : confirmLogout ? '再按一次確認登出' : '登出帳號'}
          </button>
          <p className="muted small">版本 {__BUILD__}</p>
        </div>
      </div>
    </div>
  )
}
