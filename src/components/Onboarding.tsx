import { useState, type FormEvent } from 'react'
import { signOut, type User } from 'firebase/auth'
import { auth } from '../lib/firebase'
import { createHousehold, joinHousehold } from '../lib/data'
import { disablePush } from '../lib/push'
import { Logo } from './Logo'

interface Props {
  user: User
  /** Kept by the parent: a refused join briefly unmounts this screen. */
  error: string
  setError: (e: string) => void
}

export function Onboarding({ user, error, setError }: Props) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmCreate, setConfirmCreate] = useState(false)

  async function run(fn: () => Promise<void>) {
    setError('')
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      setError((e as Error).message || '發生錯誤，請再試一次。')
    } finally {
      setBusy(false)
    }
  }

  function join(e: FormEvent) {
    e.preventDefault()
    run(() => joinHousehold(user, code.trim()))
  }

  async function handleSignOut() {
    setBusy(true)
    await disablePush(user.uid).catch(() => {})
    await signOut(auth!)
  }

  return (
    <main className="center-screen">
      <Logo size={64} />
      <h1>歡迎！</h1>
      <p className="muted">先建立你們的「家」，或輸入伴侶的邀請碼加入。</p>

      <div className="stack">
        {confirmCreate ? (
          <div className="onboarding-confirm">
            <p className="muted small">確定要建立全新的「家」嗎？如伴侶已建立，請直接於下方輸入邀請碼。</p>
            <div className="row">
              <button type="button" className="btn ghost" style={{ flex: 1 }} disabled={busy} onClick={() => setConfirmCreate(false)}>取消</button>
              <button type="button" className="btn primary" style={{ flex: 1 }} disabled={busy} onClick={() => run(() => createHousehold(user))}>確定建立</button>
            </div>
          </div>
        ) : (
          <button className="btn primary" disabled={busy} onClick={() => setConfirmCreate(true)}>
            建立新的家
          </button>
        )}
        <div className="divider"><span>或者</span></div>
        <form className="stack" onSubmit={join}>
          <input className="field code" inputMode="numeric" pattern="\d{6}" maxLength={6}
            placeholder="輸入 6 位數邀請碼" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          <button className="btn ghost" disabled={busy || code.length !== 6}>加入伴侶的家</button>
        </form>
      </div>
      {error && <p className="error">{error}</p>}
      <button className="link" disabled={busy} onClick={handleSignOut}>登出</button>
    </main>
  )
}
