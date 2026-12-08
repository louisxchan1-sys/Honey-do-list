import { useState, type FormEvent } from 'react'
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth'
import { auth } from '../lib/firebase'
import { Logo } from './Logo'

export function SignIn() {
  const [mode, setMode] = useState<'choose' | 'email'>('choose')
  const [isNew, setIsNew] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function google() {
    setError('')
    try {
      await signInWithPopup(auth!, new GoogleAuthProvider())
    } catch (e) {
      setError('Google 登入未能完成。可改用電郵登入。')
      console.error(e)
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (isNew) {
        const cred = await createUserWithEmailAndPassword(auth!, email.trim(), password)
        if (name.trim()) await updateProfile(cred.user, { displayName: name.trim() })
      } else {
        await signInWithEmailAndPassword(auth!, email.trim(), password)
      }
    } catch (err) {
      const code = (err as { code?: string }).code ?? ''
      setError(
        code.includes('email-already-in-use') ? '這個電郵已註冊，請改按「登入」。'
        : code.includes('weak-password') ? '密碼最少 6 個字元。'
        : code.includes('invalid') || code.includes('wrong') || code.includes('not-found') ? '電郵或密碼不正確。'
        : '登入失敗，請稍後再試。',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="center-screen">
      <Logo size={88} />
      <h1 className="brand">Honey-do</h1>
      <p className="muted">兩個人的家務清單，即時同步。</p>

      {mode === 'choose' ? (
        <div className="stack">
          <button className="btn primary" onClick={google}>用 Google 登入</button>
          <button className="btn ghost" onClick={() => setMode('email')}>用電郵登入</button>
        </div>
      ) : (
        <form className="stack" onSubmit={submit}>
          {isNew && (
            <input className="field" placeholder="你的稱呼（例如 Louis）" value={name}
              onChange={(e) => setName(e.target.value)} autoComplete="nickname" />
          )}
          <input className="field" type="email" placeholder="電郵" value={email} required
            onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <input className="field" type="password" placeholder="密碼（最少 6 個字元）" value={password} required
            onChange={(e) => setPassword(e.target.value)} autoComplete={isNew ? 'new-password' : 'current-password'} />
          <button className="btn primary" disabled={busy}>{isNew ? '註冊' : '登入'}</button>
          <button type="button" className="link" onClick={() => setIsNew(!isNew)}>
            {isNew ? '已有帳號？登入' : '第一次用？註冊新帳號'}
          </button>
          <button type="button" className="link" onClick={() => setMode('choose')}>返回</button>
        </form>
      )}
      {error && <p className="error">{error}</p>}
    </main>
  )
}
