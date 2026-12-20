export type Page = 'tasks' | 'calendar' | 'chat' | 'shopping' | 'expenses' | 'trips' | 'albums' | 'pet'

export function TabBar({ page, onChange, unread }: { page: Page; onChange: (p: Page) => void; unread: number }) {
  return (
    <nav className="tabbar">
      <button className={page === 'tasks' ? 'on' : ''} onClick={() => onChange('tasks')}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" /></svg>
        <span>任務</span>
      </button>
      <button className={page === 'calendar' ? 'on' : ''} onClick={() => onChange('calendar')}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
        <span>行事曆</span>
      </button>
      <button className={page === 'chat' ? 'on' : ''} onClick={() => onChange('chat')}>
        <span className="tab-icon">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12Z" /></svg>
          {unread > 0 && <span className="tab-badge" aria-label={`${unread} 條未讀`}>{unread > 99 ? '99+' : unread}</span>}
        </span>
        <span>聊天室</span>
      </button>
      <button className={page === 'shopping' ? 'on' : ''} onClick={() => onChange('shopping')}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L20 8H6.2" /><circle cx="9.5" cy="20" r="1.3" /><circle cx="17" cy="20" r="1.3" /></svg>
        <span>購物</span>
      </button>
      <button className={page === 'expenses' ? 'on' : ''} onClick={() => onChange('expenses')}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M7 15h4" /></svg>
        <span>記帳</span>
      </button>
      <button className={page === 'trips' ? 'on' : ''} onClick={() => onChange('trips')}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
        <span>行程</span>
      </button>
      <button className={page === 'albums' ? 'on' : ''} onClick={() => onChange('albums')}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 17l-5-5-9 8" /></svg>
        <span>相簿</span>
      </button>
      <button className={page === 'pet' ? 'on' : ''} onClick={() => onChange('pet')}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20c0-4 3-7 7-7s7 3 7 7Z" /><path d="M7 13 6 5l4 3h4l4-3-1 8" /></svg>
        <span>寵物</span>
      </button>
    </nav>
  )
}
