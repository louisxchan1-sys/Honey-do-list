import { useEffect, useState } from 'react'
import type { User } from 'firebase/auth'
import { isConfigured } from './lib/firebase'
import { ensureProfile, useAuthUser, useHousehold, useHouseholdId } from './lib/data'
import { Home } from './components/Home'
import { Onboarding } from './components/Onboarding'
import { SignIn } from './components/SignIn'
import { Logo } from './components/Logo'
import { Albums } from './components/Albums'
import { TabBar, type Page } from './components/TabBar'

function Splash() {
  return (
    <main className="center-screen">
      <Logo size={72} />
    </main>
  )
}

function NotConfigured() {
  return (
    <main className="center-screen">
      <Logo size={64} />
      <h1>未連接 Firebase</h1>
      <p className="muted">請在 Vercel 的 Environment Variables（或本機 .env.local）填上 VITE_FIREBASE_* 設定，然後重新部署。</p>
    </main>
  )
}

export default function App() {
  if (!isConfigured) return <NotConfigured />
  return <Signed />
}

function Signed() {
  const user = useAuthUser()
  if (user === undefined) return <Splash />
  if (user === null) return <SignIn />
  // Keyed by uid so nothing from a previous account lingers after switching.
  return <SignedIn key={user.uid} user={user} />
}

function SignedIn({ user }: { user: User }) {
  const householdId = useHouseholdId(user.uid)
  const household = useHousehold(householdId)
  const [joinError, setJoinError] = useState('')
  const [page, setPage] = useState<Page>('tasks')

  useEffect(() => {
    ensureProfile(user).catch(console.error)
  }, [user])

  if (householdId === undefined) return <Splash />
  if (householdId === null) return <Onboarding user={user} error={joinError} setError={setJoinError} />
  if (!household) return <Splash />
  return (
    <>
      {page === 'tasks' ? <Home user={user} household={household} /> : <Albums user={user} household={household} />}
      <TabBar page={page} onChange={setPage} />
    </>
  )
}
