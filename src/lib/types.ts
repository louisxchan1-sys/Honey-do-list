import type { Timestamp } from 'firebase/firestore'

/** 'both' means the job belongs to both people. Otherwise a member uid. */
export type Assignee = string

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
  /** Local date as YYYY-MM-DD, or null for no due date. */
  dueDate: string | null
  done: boolean
  doneAt: Timestamp | null
  doneBy: string | null
  createdBy: string
  createdAt: Timestamp | null
}

export type TaskInput = Pick<Task, 'title' | 'note' | 'assignee' | 'dueDate'>
