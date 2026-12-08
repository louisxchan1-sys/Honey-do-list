export type Page = 'tasks' | 'albums'

export function TabBar({ page, onChange }: { page: Page; onChange: (p: Page) => void }) {
  return (
    <nav className="tabbar">
      <button className={page === 'tasks' ? 'on' : ''} onClick={() => onChange('tasks')}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" /></svg>
        <span>家務</span>
      </button>
      <button className={page === 'albums' ? 'on' : ''} onClick={() => onChange('albums')}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 17l-5-5-9 8" /></svg>
        <span>相簿</span>
      </button>
    </nav>
  )
}
