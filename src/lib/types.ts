import type { Timestamp } from 'firebase/firestore'

/** 'both' means the job belongs to both people. Otherwise a member uid. */
export type Assignee = string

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
}

export interface Task {
  id: string
  title: string
  note: string
  assignee: Assignee
  /** 緊急任務：對方首次開 app 會彈出一次。 */
  urgent?: boolean
  /** uids who have already seen the urgent pop-up for this job. */
  seenBy?: string[]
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

export type TaskInput = Pick<Task, 'title' | 'note' | 'assignee' | 'dueDate'> & { urgent: boolean; repeat: Repeat | null }
