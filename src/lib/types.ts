import type { Timestamp } from 'firebase/firestore'

/** 'both' means the job belongs to both people. Otherwise a member uid. */
export type Assignee = string

/** 小／中／大 — sets the job's base points (see lib/points.ts). */
export type Size = 's' | 'm' | 'l'

/** 重複：每日、每星期某幾日（0＝日…6＝六）、每月某號（月尾不足就用最後一日）。 */
export type Repeat =
  | { freq: 'daily' }
  | { freq: 'weekly'; days: number[] }
  | { freq: 'monthly'; day: number }

export interface Household {
  id: string
  members: string[]
  memberNames: Record<string, string>
  inviteCode: string
  /** 「我們已經在一起 N 天」：開始日（YYYY-MM-DD）同合照（JPEG data URL）。 */
  together?: { startDate: string | null; photo: string | null }
  /** Custom titles for LV1–LV10; falls back to DEFAULT_TITLES. */
  levelTitles?: string[]
}

export interface Task {
  id: string
  title: string
  note: string
  assignee: Assignee
  /** Missing on jobs made before points existed: counts as 中. */
  size?: Size
  /** Local date as YYYY-MM-DD, or null for no due date. */
  dueDate: string | null
  /** Missing or null = 不重複. A repeating job always has a due date. */
  repeat?: Repeat | null
  /** Set when a repeating job is ticked: the id of the next round it made. */
  nextId?: string | null
  done: boolean
  doneAt: Timestamp | null
  doneBy: string | null
  createdBy: string
  createdAt: Timestamp | null
}

export type TaskInput = Pick<Task, 'title' | 'note' | 'assignee' | 'dueDate'> & { size: Size; repeat: Repeat | null }

/**
 * One line of the points ledger: households/{hid}/points/{id}.
 * 'done' lines are written by the app when a job is ticked (deleted again if unticked);
 * 'late' lines are written by the server when a job goes past its due date.
 */
export interface PointEntry {
  id: string
  uid: string
  amount: number
  kind: 'done' | 'late'
  taskId: string
  title: string
  /** Milliseconds; pending local writes are estimated. */
  at: number
}
