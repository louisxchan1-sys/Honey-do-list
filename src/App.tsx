import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { signOut, type User } from 'firebase/auth'
import { auth, isConfigured } from './lib/firebase'
import type { Household } from './lib/types'
import { clearHouseholdLink, ensureProfile, markUrgentSeen, useAuthUser, useHousehold, useHouseholdId, usePet, useTasks } from './lib/data'
import { petDisplayName } from './lib/pet'
import { unreadCount, useChatReads, useMessages } from './lib/chat'
import { useActiveMatches } from './lib/gamesDb'
import { disablePush } from './lib/push'
import { fire } from './lib/toast'
import { useVisualViewport } from './lib/useEscape'
import { Home } from './components/Home'
import { Onboarding } from './components/Onboarding'
import { SignIn } from './components/SignIn'
import { Logo } from './components/Logo'
import { Us } from './components/Us'
import { TabBar } from './components/TabBar'
import { US_PAGES, type Page, type Tab } from './lib/pages'
import { PetPage } from './components/Pet'
import { ToastHost } from './components/ToastHost'
import { UrgentPopup } from './components/UrgentPopup'

// 非首屏模組全部按需懶載入，大幅縮減手機首屏 JS 下載量。
const Calendar = lazy(() => import('./components/Calendar').then((m) => ({ default: m.Calendar })))
const Chat = lazy(() => import('./components/Chat').then((m) => ({ default: m.Chat })))
const Expenses = lazy(() => import('./components/Expenses').then((m) => ({ default: m.Expenses })))
const Albums = lazy(() => import('./components/Albums').then((m) => ({ default: m.Albums })))
const Trips = lazy(() => import('./components/Trips').then((m) => ({ default: m.Trips })))
const Shopping = lazy(() => import('./components/Shopping').then((m) => ({ default: m.Shopping })))
const DatePlaces = lazy(() => import('./components/DatePlaces').then((m) => ({ default: m.DatePlaces })))
const Games = lazy(() => import('./components/Games').then((m) => ({ default: m.Games })))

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

function HouseholdMissing({ user }: { user: User }) {
  const [busy, setBusy] = useState(false)
  async function reset() {
    setBusy(true)
    await fire(clearHouseholdLink(user.uid), '未能重設家庭連結，請稍後再試。')
    setBusy(false)
  }
  async function logout() {
    setBusy(true)
    await disablePush(user.uid).catch(() => {})
    await signOut(auth!)
  }
  return (
    <main className="center-screen">
      <Logo size={64} />
      <h1>找不到這個家</h1>
      <p className="muted">你的帳號所連接的家可能已不存在或無權讀取，請重新配對。</p>
      <div className="stack">
        <button className="btn primary" disabled={busy} onClick={reset}>重新建立或加入家</button>
        <button className="btn ghost" disabled={busy} onClick={logout}>登出帳號</button>
      </div>
    </main>
  )
}

export default function App() {
  useVisualViewport()
  if (!isConfigured) return <NotConfigured />
  return (
    <>
      <Signed />
      <ToastHost />
    </>
  )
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
  if (household === undefined) return <Splash />
  if (household === null) return <HouseholdMissing user={user} />
  return <Pages user={user} household={household} />
}

type AppPage = Page | 'homePet'
const PAGES: Page[] = ['tasks', 'calendar', 'chat', 'expenses', 'us', ...US_PAGES]
const startParam = (name: string) => new URLSearchParams(location.search).get(name)
const startPage = (): AppPage => PAGES.find((p) => p === startParam('page')) ?? 'tasks'

function Pages({ user, household }: { user: User; household: Household }) {
  const [page, setPageState] = useState<AppPage>(startPage)
  /** Google 日曆連接完返回時帶的 ?gcal=…（只讀一次，之後清除網址參數）。 */
  const [gcal] = useState(() => startParam('gcal'))
  const hid = household.id
  const tasks = useTasks(hid)
  const [chatLimit, setChatLimit] = useState(300)
  const messages = useMessages(hid, chatLimit)
  const reads = useChatReads(hid)
  const pet = usePet(hid)
  const activeMatches = useActiveMatches(hid, user.uid)
  const [openMatch, setOpenMatch] = useState<string | null>(null)
  const [inSubDetail, setInSubDetail] = useState(false)
  /** 引用任務：由任務「在聊天室討論」帶過來，等待發送。 */
  const [mention, setMention] = useState<string | null>(null)
  /** 由聊天室或日曆點擊任務卡：轉到首頁打開該任務。 */
  const [openTask, setOpenTask] = useState<string | null>(null)
  /** 由日曆頁快速新增指定到期日任務。 */
  const [newTaskDate, setNewTaskDate] = useState<string | null>(null)
  /** 本次開啟已關閉的緊急彈窗（避免等待 seenBy 寫回時重複彈出）。 */
  const [closedUrgent, setClosedUrgent] = useState<Set<string>>(new Set())
  const scrollRef = useRef<HTMLDivElement>(null)

  const setPage = useCallback((next: AppPage) => {
    setPageState((prev) => {
      if (prev === next) return prev
      try { history.pushState({ page: next }, '') } catch { /* ignore */ }
      return next
    })
    setInSubDetail(false)
  }, [])

  const goMatch = useCallback((id: string) => {
    setOpenMatch(id)
    setPage('games')
  }, [setPage])

  useEffect(() => {
    scrollRef.current?.scrollTo(0, 0)
  }, [page])

  // 整合瀏覽器／Android 返回鍵，避免按返回直接退出整個 PWA。
  useEffect(() => {
    try { history.replaceState({ page: startPage() }, '', location.pathname) } catch { /* ignore */ }
    const onPop = (e: PopStateEvent) => {
      const target = (e.state as { page?: AppPage } | null)?.page
      if (openMatch) {
        setOpenMatch(null)
        return
      }
      if (target) {
        setPageState(target)
        setInSubDetail(false)
      } else {
        setPageState('tasks')
        setInSubDetail(false)
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [openMatch])

  // Tapping a notification while the app is open.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === 'open-page' && PAGES.includes(e.data.page)) setPage(e.data.page)
    }
    navigator.serviceWorker.addEventListener('message', onMsg)
    return () => navigator.serviceWorker.removeEventListener('message', onMsg)
  }, [setPage])

  const tab: Tab = page === 'homePet' ? 'tasks' :
    page === 'tasks' || page === 'calendar' || page === 'chat' || page === 'expenses' ? page : 'us'
  const unread = page === 'chat' ? 0 : unreadCount(messages, user.uid, reads[user.uid])
  const petName = petDisplayName(pet)
  const inGameMatch = page === 'games' && openMatch !== null
  // 三級詳情頁（單一行程、單一遊戲對局）本身已有返回掣，隱藏外層「返回我們」避免雙重返回。
  const showOuterBack = page !== tab && !inGameMatch && !inSubDetail

  // 全局緊急任務彈窗：無論由哪一個分頁或通知進入 App 都能即時提醒。
  const urgentPopup = (tasks ?? []).find(
    (t) => t.urgent && !t.done && t.createdBy !== user.uid && !(t.seenBy ?? []).includes(user.uid) && !closedUrgent.has(t.id),
  )

  return (
    <div className="app-shell">
      <div ref={scrollRef} className={page === 'chat' ? 'app-pane-chat' : 'app-scroll'}>
        {showOuterBack && (
          <button className="link tap us-back" onClick={() => setPage(tab)}>
            ‹ 返回{page === 'homePet' ? '首頁' : '我們'}
          </button>
        )}
        <Suspense fallback={<p role="status" className="muted center loading">載入中…</p>}>
          {page === 'us' ? (
            <Us household={household} myUid={user.uid} pet={pet} petName={petName} onOpen={setPage} />
          ) : page === 'tasks' ? (
            <Home
              user={user}
              household={household}
              tasks={tasks}
              openTask={openTask}
              onOpened={() => setOpenTask(null)}
              newTaskDate={newTaskDate}
              onNewTaskHandled={() => setNewTaskDate(null)}
              pet={pet}
              onOpenPet={() => setPage('homePet')}
              matches={activeMatches}
              onOpenMatch={goMatch}
              onMention={(id) => { setMention(id); setPage('chat') }}
            />
          ) : page === 'calendar' ? (
            <Calendar
              user={user}
              household={household}
              tasks={tasks}
              gcal={gcal}
              onOpenTask={(id) => { setOpenTask(id); setPage('tasks') }}
              onAddTaskForDate={(iso) => { setNewTaskDate(iso); setPage('tasks') }}
            />
          ) : page === 'chat' ? (
            <Chat
              user={user}
              household={household}
              messages={messages}
              hasMore={messages !== null && messages.length >= chatLimit}
              onLoadMore={() => setChatLimit((n) => n + 200)}
              reads={reads}
              tasks={tasks}
              mention={mention}
              setMention={setMention}
              onOpenTask={(id) => { setOpenTask(id); setPage('tasks') }}
              matches={activeMatches}
              onOpenMatch={goMatch}
            />
          ) : page === 'shopping' ? (
            <Shopping pet={pet} user={user} household={household} petName={petName} />
          ) : page === 'expenses' ? (
            <Expenses user={user} household={household} />
          ) : page === 'pet' || page === 'homePet' ? (
            <PetPage householdId={hid} pet={pet} />
          ) : page === 'games' ? (
            <Games
              user={user}
              household={household}
              openMatch={openMatch}
              setOpenMatch={setOpenMatch}
            />
          ) : page === 'trips' ? (
            <Trips user={user} household={household} onDetailChange={setInSubDetail} />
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
        </Suspense>
      </div>
      {!inGameMatch && <TabBar page={tab} onChange={setPage} unread={unread} />}
      {urgentPopup && (
        <UrgentPopup
          task={urgentPopup}
          household={household}
          onClose={() => {
            setClosedUrgent((s) => new Set(s).add(urgentPopup.id))
            fire(markUrgentSeen(hid, urgentPopup.id, user.uid), '未能標記緊急任務已讀。')
          }}
        />
      )}
    </div>
  )
}
