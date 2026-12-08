import { useState, type FormEvent } from 'react'
import { signOut, type User } from 'firebase/auth'
import { auth } from '../lib/firebase'
import { createHousehold, joinHousehold } from '../lib/data'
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

  async function run(fn: () => Promise<void>) {
    setError('')
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      setError((e as Error).message || '出錯了，請再試一次。')
    } finally {
      setBusy(false)
    }
  }

  function join(e: FormEvent) {
    e.preventDefault()
    run(() => joinHousehold(user, code.trim()))
  }

  return (
    <main className="center-screen">
      <Logo size={64} />
      <h1>歡迎！</h1>
      <p className="muted">先建立你們的「家」，再把邀請碼給伴侶。</p>

      <div className="stack">
        <button className="btn primary" disabled={busy} onClick={() => run(() => createHousehold(user))}>
          建立新的家
        </button>
        <div className="divider"><span>或者</span></div>
        <form className="stack" onSubmit={join}>
          <input className="field code" inputMode="numeric" pattern="\d{6}" maxLength={6}
            placeholder="輸入 6 位數邀請碼" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          <button className="btn ghost" disabled={busy || code.length !== 6}>加入伴侶的家</button>
        </form>
      </div>
      {error && <p className="error">{error}</p>}
      <button className="link" onClick={() => signOut(auth!)}>登出</button>
    </main>
  )
}
