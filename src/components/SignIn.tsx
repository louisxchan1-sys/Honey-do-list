import { useEffect, useState, type FormEvent } from 'react'
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getRedirectResult,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  updateProfile,
} from 'firebase/auth'
import { auth } from '../lib/firebase'
import { Logo } from './Logo'

const isStandalonePWA = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true)

export function SignIn() {
  const [mode, setMode] = useState<'choose' | 'email' | 'reset'>('choose')
  const [isNew, setIsNew] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  // 處理從 Google 導向登入返回時的錯誤回饋。
  useEffect(() => {
    if (!auth) return
    getRedirectResult(auth).catch((e) => {
      console.error(e)
      setError('Google 登入未能完成，可改用電郵登入。')
    })
  }, [])

  function switchMode(next: 'choose' | 'email' | 'reset') {
    setMode(next)
    setError('')
    setNotice('')
  }

  async function google() {
    if (busy) return
    setError('')
    setNotice('')
    setBusy(true)
    const provider = new GoogleAuthProvider()
    try {
      if (isStandalonePWA()) {
        await signInWithRedirect(auth!, provider)
        return
      }
      await signInWithPopup(auth!, provider)
    } catch (e) {
      const code = (e as { code?: string }).code ?? ''
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try {
          await signInWithRedirect(auth!, provider)
          return
        } catch (err) {
          console.error(err)
        }
      }
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setError('Google 登入未能完成，可改用電郵登入。')
      }
      console.error(e)
    } finally {
      setBusy(false)
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth!, email.trim())
        setNotice('重設密碼郵件已寄出，請檢查收件匣（含垃圾郵件）。')
      } else if (isNew) {
        const cred = await createUserWithEmailAndPassword(auth!, email.trim(), password)
        if (name.trim()) await updateProfile(cred.user, { displayName: name.trim() })
      } else {
        await signInWithEmailAndPassword(auth!, email.trim(), password)
      }
    } catch (err) {
      const code = (err as { code?: string }).code ?? ''
      setError(
        code.includes('email-already-in-use') ? '這個電郵已註冊，請改按「登入」。'
        : code.includes('weak-password') ? '密碼最少需要 6 個字元。'
        : code.includes('too-many-requests') ? '嘗試次數過多，請稍後再試。'
        : code.includes('invalid') || code.includes('wrong') || code.includes('not-found') ? '電郵或密碼不正確。'
        : mode === 'reset' ? '未能寄出重設郵件，請確認電郵地址。'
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
      <p className="muted">兩個人的生活清單與互動空間，即時同步。</p>

      {mode === 'choose' ? (
        <div className="stack">
          <button className="btn primary" disabled={busy} onClick={google}>{busy ? '連接中…' : '用 Google 登入'}</button>
          <button className="btn ghost" disabled={busy} onClick={() => switchMode('email')}>用電郵登入</button>
        </div>
      ) : mode === 'reset' ? (
        <form className="stack" onSubmit={submit}>
          <input className="field" type="email" placeholder="註冊電郵" value={email} required
            onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <button className="btn primary" disabled={busy}>{busy ? '寄送中…' : '寄送重設密碼郵件'}</button>
          <button type="button" className="link" onClick={() => switchMode('email')}>返回電郵登入</button>
        </form>
      ) : (
        <form className="stack" onSubmit={submit}>
          {isNew && (
            <input className="field" placeholder="你的稱呼" value={name}
              onChange={(e) => setName(e.target.value)} autoComplete="nickname" />
          )}
          <input className="field" type="email" placeholder="電郵" value={email} required
            onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <input className="field" type="password" placeholder="密碼（最少 6 個字元）" value={password} required
            onChange={(e) => setPassword(e.target.value)} autoComplete={isNew ? 'new-password' : 'current-password'} />
          <button className="btn primary" disabled={busy}>{isNew ? '註冊' : '登入'}</button>
          {!isNew && (
            <button type="button" className="link" onClick={() => switchMode('reset')}>忘記密碼？</button>
          )}
          <button type="button" className="link" onClick={() => { setIsNew(!isNew); setError(''); setNotice('') }}>
            {isNew ? '已有帳號？登入' : '第一次用？註冊新帳號'}
          </button>
          <button type="button" className="link" onClick={() => switchMode('choose')}>返回</button>
        </form>
      )}
      {notice && <p className="muted small">{notice}</p>}
      {error && <p className="error">{error}</p>}
    </main>
  )
}
