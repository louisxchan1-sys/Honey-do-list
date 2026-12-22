import { useEffect, useRef, useState } from 'react'
import type { User } from 'firebase/auth'
import { isConfigured } from './lib/firebase'
import type { Household } from './lib/types'
import { ensureProfile, useAuthUser, useHousehold, useHouseholdId, usePet, useTasks } from './lib/data'
import { petDisplayName } from './lib/pet'
import { unreadCount, useChatReads, useMessages } from './lib/chat'
import { Chat } from './components/Chat'
import { Shopping } from './components/Shopping'
import { Home } from './components/Home'
import { Onboarding } from './components/Onboarding'
import { SignIn } from './components/SignIn'
import { Logo } from './components/Logo'
import { Expenses } from './components/Expenses'
import { Albums } from './components/Albums'
import { Calendar } from './components/Calendar'
import { Trips } from './components/Trips'
import { DatePlaces } from './components/DatePlaces'
import { Us } from './components/Us'
import { TabBar, US_PAGES, type Page, type Tab } from './components/TabBar'
import { PetPage } from './components/Pet'
import { Games } from './components/Games'
import { useMatches } from './lib/gamesDb'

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

const PAGES: Page[] = ['tasks', 'calendar', 'chat', 'expenses', 'us', ...US_PAGES]
const startParam = (name: string) => new URLSearchParams(location.search).get(name)
const startPage = (): Page => PAGES.find((p) => p === startParam('page')) ?? 'tasks'

function Pages({ user, household }: { user: User; household: Household }) {
  const [page, setPage] = useState<Page | 'homePet'>(startPage)
  /** Google 日曆連接完返嚟帶住嘅 ?gcal=…（只讀一次，之後網址會清走）。 */
  const [gcal] = useState(() => startParam('gcal'))
  const hid = household.id
  const tasks = useTasks(hid)
  const messages = useMessages(hid)
  const reads = useChatReads(hid)
  const pet = usePet(hid)
  const matches = useMatches(hid, user.uid)
  const [openMatch, setOpenMatch] = useState<string | null>(null)
  const goMatch = (id: string) => { setOpenMatch(id); setPage('games') }
  /** 引用任務：由任務「喺聊天室講」帶過嚟，等緊發送。 */
  const [mention, setMention] = useState<string | null>(null)
  /** 由聊天室撳任務卡：轉去任務頁打開嗰個任務。 */
  const [openTask, setOpenTask] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scrollRef.current?.scrollTo(0, 0)
  }, [page])

  // Tapping a chat notification while the app is open.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMsg = (e: MessageEvent) => { if (e.data?.type === 'open-page' && PAGES.includes(e.data.page)) setPage(e.data.page) }
    navigator.serviceWorker.addEventListener('message', onMsg)
    return () => navigator.serviceWorker.removeEventListener('message', onMsg)
  }, [])
  useEffect(() => {
    if (location.search) history.replaceState(null, '', location.pathname)
  }, [])

  const tab: Tab = page === 'homePet' ? 'tasks' :
    page === 'tasks' || page === 'calendar' || page === 'chat' || page === 'expenses' ? page : 'us'
  const unread = page === 'chat' ? 0 : unreadCount(messages, user.uid, reads[user.uid])
  const petName = petDisplayName(pet)

  return (
    <div className="app-shell">
      <div ref={scrollRef} className={page === 'chat' ? 'app-pane-chat' : 'app-scroll'}>
        {page !== tab && (
          <button className="link tap us-back" onClick={() => setPage(tab)}>
            ‹ 返回{page === 'homePet' ? '首頁' : '我們'}
          </button>
        )}
        {page === 'us' ? (
          <Us household={household} myUid={user.uid} pet={pet} petName={petName} onOpen={setPage} />
        ) : page === 'tasks' ? (
          <Home user={user} household={household} tasks={tasks} openTask={openTask} onOpened={() => setOpenTask(null)} pet={pet} onOpenPet={() => setPage('homePet')}
            matches={matches} onOpenMatch={goMatch}
            onMention={(id) => { setMention(id); setPage('chat') }} />
        ) : page === 'calendar' ? (
          <Calendar user={user} household={household} tasks={tasks} gcal={gcal} onOpenTask={(id) => { setOpenTask(id); setPage('tasks') }} />
        ) : page === 'chat' ? (
          <Chat user={user} household={household} messages={messages} reads={reads} tasks={tasks}
            mention={mention} setMention={setMention} onOpenTask={(id) => { setOpenTask(id); setPage('tasks') }}
            matches={matches} onOpenMatch={goMatch} />
        ) : page === 'shopping' ? (
          <Shopping pet={pet} user={user} household={household} petName={petName} />
        ) : page === 'expenses' ? (
          <Expenses user={user} household={household} />
        ) : page === 'pet' || page === 'homePet' ? (
          <PetPage householdId={hid} pet={pet} />
        ) : page === 'games' ? (
          <Games user={user} household={household} matches={matches} openMatch={openMatch} setOpenMatch={setOpenMatch} />
        ) : page === 'trips' ? (
          <Trips user={user} household={household} />
        ) : page === 'datePlaces' ? (
          <DatePlaces
            user={user}
            household={household}
            onOpenCalendar={() => setPage('calendar')}
            onOpenChat={() => setPage('chat')}
          />
        ) : (
          <Albums user={user} household={household} petName={petName} />
        )}
      </div>
      <TabBar page={tab} onChange={setPage} unread={unread} />
    </div>
  )
}
