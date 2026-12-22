export type Tab = 'tasks' | 'calendar' | 'chat' | 'expenses' | 'us'
export const US_PAGES = ['albums', 'trips', 'shopping', 'datePlaces', 'pet', 'games'] as const
export type Page = Tab | typeof US_PAGES[number]

export function TabBar({ page, onChange, unread }: { page: Tab; onChange: (p: Tab) => void; unread: number }) {
  return (
    <nav className="tabbar">
      <button aria-current={page === 'tasks' ? 'page' : undefined} className={page === 'tasks' ? 'on' : ''} onClick={() => onChange('tasks')}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" /></svg>
        <span>首頁</span>
      </button>
      <button aria-current={page === 'calendar' ? 'page' : undefined} className={page === 'calendar' ? 'on' : ''} onClick={() => onChange('calendar')}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
        <span>日曆</span>
      </button>
      <button aria-current={page === 'chat' ? 'page' : undefined} className={page === 'chat' ? 'on' : ''} onClick={() => onChange('chat')}>
        <span className="tab-icon">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12Z" /></svg>
          {unread > 0 && <span className="tab-badge" aria-label={`${unread} 條未讀`}>{unread > 99 ? '99+' : unread}</span>}
        </span>
        <span>聊天</span>
      </button>
      <button aria-current={page === 'expenses' ? 'page' : undefined} className={page === 'expenses' ? 'on' : ''} onClick={() => onChange('expenses')}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M7 15h4" /></svg>
        <span>記帳</span>
      </button>
      <button aria-current={page === 'us' ? 'page' : undefined} className={page === 'us' ? 'on' : ''} onClick={() => onChange('us')}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21 3.6 12.4C-1 7.4 6 0 12 6c6-6 13 1.4 8.4 6.4Z" /></svg>
        <span>我們</span>
      </button>
    </nav>
  )
}
