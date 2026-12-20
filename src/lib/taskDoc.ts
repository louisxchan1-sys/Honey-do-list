import { serverTimestamp } from 'firebase/firestore'
import type { TaskInput } from './types'

export function taskDoc(uid: string, input: TaskInput) {
  return {
    ...input,
    seenBy: [uid],
    done: false,
    doneAt: null,
    doneBy: null,
    createdBy: uid,
    createdAt: serverTimestamp(),
  }
}
