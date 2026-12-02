export type TaskStatus = 'queued' | 'in_progress' | 'waiting_input' | 'waiting_approval' | 'completed' | 'failed' | 'paused' | 'cancelled'
export type StepStatus = TaskStatus

export interface TaskStep {
  id: string
  title: string
  /** Instruction executed by the model for this step. */
  prompt: string
  /** Run together with adjacent pending steps that are also marked parallel. */
  parallel?: boolean
  /** Pause for explicit user approval before running this step. */
  approvalBefore?: boolean
  approved?: boolean
  status: StepStatus
  output?: string
  error?: string
  question?: string
  userInput?: string
  startedAt?: number
  endedAt?: number
}

/** Operational log entry (what the system did) – never model reasoning. */
export interface TaskEvent {
  at: number
  text: string
  level?: 'info' | 'warn' | 'error'
}

export interface Task {
  id: string
  threadId: string
  projectId: string | null
  name: string
  status: TaskStatus
  steps: TaskStep[]
  events: TaskEvent[]
  createdAt: number
  startedAt?: number
  endedAt?: number
  /** Accumulated active run time (excludes paused / waiting periods). */
  activeMs: number
  runStartedAt?: number
  result?: string
}

export const ACTIVE: TaskStatus[] = ['queued', 'in_progress', 'waiting_input', 'waiting_approval', 'paused']
export const isActive = (t: Task) => ACTIVE.includes(t.status)
export const progressOf = (t: Task) => (t.steps.length ? Math.round((t.steps.filter((s) => s.status === 'completed').length / t.steps.length) * 100) : 0)
export const elapsedOf = (t: Task, now = Date.now()) => t.activeMs + (t.runStartedAt ? now - t.runStartedAt : 0)
