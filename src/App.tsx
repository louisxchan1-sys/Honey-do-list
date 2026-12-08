import { useEffect, useState } from 'react'
import type { User } from 'firebase/auth'
import { isConfigured } from './lib/firebase'
import type { Household } from './lib/types'
import { ensureProfile, useAuthUser, useHousehold, useHouseholdId, useTasks } from './lib/data'
import { unreadCount, useChatReads, useMessages } from './lib/chat'
import { Chat } from './components/Chat'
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

  useEffect(() => {
    ensureProfile(user).catch(console.error)
  }, [user])

  if (householdId === undefined) return <Splash />
  if (householdId === null) return <Onboarding user={user} error={joinError} setError={setJoinError} />
  if (!household) return <Splash />
  return <Pages user={user} household={household} />
}

const startPage = (): Page => (new URLSearchParams(location.search).get('page') === 'chat' ? 'chat' : 'tasks')

function Pages({ user, household }: { user: User; household: Household }) {
  const [page, setPage] = useState<Page>(startPage)
  const hid = household.id
  const tasks = useTasks(hid)
  const messages = useMessages(hid)
  const reads = useChatReads(hid)
  /** 引用任務：由任務「喺聊天室講」帶過嚟，等緊發送。 */
  const [mention, setMention] = useState<string | null>(null)
  /** 由聊天室撳任務卡：轉去任務頁打開嗰個任務。 */
  const [openTask, setOpenTask] = useState<string | null>(null)

  // Tapping a chat notification while the app is open.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMsg = (e: MessageEvent) => { if (e.data?.type === 'open-page' && e.data.page === 'chat') setPage('chat') }
    navigator.serviceWorker.addEventListener('message', onMsg)
    return () => navigator.serviceWorker.removeEventListener('message', onMsg)
  }, [])
  useEffect(() => {
    if (location.search) history.replaceState(null, '', location.pathname)
  }, [])

  const unread = page === 'chat' ? 0 : unreadCount(messages, user.uid, reads[user.uid])

  return (
    <>
      {page === 'tasks' ? (
        <Home user={user} household={household} tasks={tasks} openTask={openTask} onOpened={() => setOpenTask(null)}
          onMention={(id) => { setMention(id); setPage('chat') }} />
      ) : page === 'chat' ? (
        <Chat user={user} household={household} messages={messages} reads={reads} tasks={tasks}
          mention={mention} setMention={setMention} onOpenTask={(id) => { setOpenTask(id); setPage('tasks') }} />
      ) : (
        <Albums user={user} household={household} />
      )}
      <TabBar page={page} onChange={setPage} unread={unread} />
    </>
  )
}
