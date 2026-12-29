export type Tab = 'tasks' | 'calendar' | 'chat' | 'expenses' | 'us'
export const US_PAGES = ['albums', 'trips', 'shopping', 'datePlaces', 'pet', 'games'] as const
export type Page = Tab | (typeof US_PAGES)[number]
