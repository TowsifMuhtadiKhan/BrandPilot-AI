import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Ban, CheckCircle2, ChevronDown, ChevronRight, CircleDashed, Loader2, Pause, PanelRightClose, Play, RotateCcw, ShieldQuestion, TriangleAlert, X, XCircle, ListChecks } from 'lucide-react'
import { useApp } from '@/store/useApp'
import { elapsedOf, isActive, progressOf, type Task, type TaskStatus } from '@/tasks/types'
import { cancelTask, pauseTask, resumeTask, retryTask } from '@/tasks/engine'
import { cn } from '@/lib/utils'

const LABEL: Record<TaskStatus, string> = {
  queued: 'Queued', in_progress: 'In progress', waiting_input: 'Waiting for input', waiting_approval: 'Waiting for approval',
  completed: 'Completed', failed: 'Failed', paused: 'Paused', cancelled: 'Cancelled',
}

export const fmt = (ms: number) => {
  const s = Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function useNow(on: boolean) {
  const [n, setN] = useState(Date.now())
  useEffect(() => {
    if (!on) return
    const i = setInterval(() => setN(Date.now()), 1000)
    return () => clearInterval(i)
  }, [on])
  return n
}

export function StatusIcon({ s, size = 14 }: { s: TaskStatus; size?: number }) {
  switch (s) {
    case 'in_progress': return <Loader2 size={size} className="animate-spin text-accent" />
    case 'completed': return <CheckCircle2 size={size} className="text-green-600" />
    case 'failed': return <XCircle size={size} className="text-red-500" />
    case 'cancelled': return <Ban size={size} className="text-muted" />
    case 'paused': return <Pause size={size} className="text-muted" />
    case 'waiting_input': case 'waiting_approval': return <ShieldQuestion size={size} className="text-amber-500" />
    default: return <CircleDashed size={size} className="text-muted" />
  }
}

function Bar({ t }: { t: Task }) {
  const p = progressOf(t)
  const indeterminate = t.status === 'in_progress' && p === 0
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
      {indeterminate ? (
        <motion.div className="h-full w-1/3 rounded-full bg-accent" animate={{ x: ['-100%', '300%'] }} transition={{ repeat: Infinity, duration: 1.4, ease: 'easeInOut' }} />
      ) : (
        <motion.div className={cn('h-full rounded-full', t.status === 'failed' ? 'bg-red-500' : 'bg-accent')} animate={{ width: `${p}%` }} />
      )}
    </div>
  )
}

function TaskItem({ t, now }: { t: Task; now: number }) {
  const [open, setOpen] = useState(isActive(t))
  const { setActive, threads } = useApp()
  const thread = threads.find((x) => x.id === t.threadId)
  const current = t.steps.find((s) => s.status === 'in_progress') ?? t.steps.find((s) => ['waiting_input', 'waiting_approval', 'failed'].includes(s.status)) ?? t.steps.find((s) => s.status === 'queued')
  const ctl = 'rounded-md border border-border px-2 py-1 text-xs hover:bg-bg inline-flex items-center gap-1'
  return (
    <div className="rounded-xl border border-border bg-bg p-3 text-sm">
      <button className="flex w-full items-start gap-2 text-left" onClick={() => setOpen(!open)}>
        <span className="mt-0.5"><StatusIcon s={t.status} /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{t.name}</span>
          <span className="text-xs text-muted">{LABEL[t.status]} · {fmt(elapsedOf(t, now))} · {progressOf(t)}% ({t.steps.filter((s) => s.status === 'completed').length}/{t.steps.length})</span>
        </span>
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      </button>
      <div className="mt-2"><Bar t={t} /></div>
      {isActive(t) && current && <p className="mt-2 text-xs text-muted">{t.status === 'in_progress' ? 'Now: ' : 'Blocked at: '}<span className="text-fg">{current.title}</span></p>}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {t.status === 'in_progress' && <button className={ctl} onClick={() => pauseTask(t.id)}><Pause size={12} /> Pause</button>}
        {t.status === 'paused' && <button className={ctl} onClick={() => resumeTask(t.id)}><Play size={12} /> Resume</button>}
        {t.status === 'failed' && <button className={ctl} onClick={() => retryTask(t.id)}><RotateCcw size={12} /> Retry</button>}
        {isActive(t) && <button className={ctl} onClick={() => cancelTask(t.id)}><X size={12} /> Cancel</button>}
        {['waiting_input', 'waiting_approval'].includes(t.status) && <button className={ctl} onClick={() => setActive(t.threadId)}>Open thread</button>}
        {thread && thread.id !== useApp.getState().activeThreadId && <button className={ctl} onClick={() => setActive(t.threadId)}>Go to “{thread.title.slice(0, 18)}”</button>}
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <ul className="mt-3 space-y-1.5">
              {t.steps.map((s) => (
                <li key={s.id} className={cn('flex items-start gap-2 text-xs', s.status === 'queued' && 'text-muted')}>
                  <span className="mt-0.5"><StatusIcon s={s.status} size={13} /></span>
                  <span className="flex-1">{s.title}{s.status === 'failed' && <span className="block text-red-500">{s.error}</span>}
                    {s.startedAt && s.endedAt && <span className="ml-1 text-muted">{fmt(s.endedAt - s.startedAt)}</span>}</span>
                </li>
              ))}
            </ul>
            <p className="mb-1 mt-3 text-xs font-medium text-muted">Execution timeline</p>
            <ul className="space-y-1 border-l border-border pl-3">
              {t.events.map((e, i) => (
                <li key={i} className={cn('text-xs', e.level === 'error' && 'text-red-500', e.level === 'warn' && 'text-amber-600')}>
                  <span className="mr-1 text-muted">{new Date(e.at).toLocaleTimeString()}</span>{e.text}
                </li>
              ))}
            </ul>
            {t.result && (
              <details className="mt-3 text-xs"><summary className="cursor-pointer text-muted">Final result</summary><pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-panel p-2">{t.result}</pre></details>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Compact indicator in the chat header; shown when the panel is collapsed. */
export function TaskPill() {
  const { tasks, taskPanel, setTaskPanel } = useApp()
  const active = tasks.filter(isActive)
  const now = useNow(active.length > 0)
  if (!active.length || taskPanel.open) return null
  const running = active.filter((t) => t.status === 'in_progress')
  const attention = active.some((t) => ['waiting_input', 'waiting_approval'].includes(t.status))
  const lead = running[0] ?? active[0]
  return (
    <button onClick={() => setTaskPanel({ open: true })} className="ml-auto flex items-center gap-2 rounded-full border border-border bg-panel px-3 py-1 text-xs" title="Open task progress" data-now={now}>
      {attention ? <ShieldQuestion size={13} className="text-amber-500" /> : <Loader2 size={13} className="animate-spin text-accent" />}
      {active.length} task{active.length > 1 ? 's' : ''} · {progressOf(lead)}%
    </button>
  )
}

export function TaskPanel() {
  const { tasks, taskPanel, setTaskPanel } = useApp()
  const [tab, setTab] = useState<'active' | 'history'>('active')
  const active = tasks.filter(isActive)
  const history = tasks.filter((t) => !isActive(t))
  const now = useNow(active.some((t) => t.status === 'in_progress'))
  const showing = taskPanel.open && tasks.length > 0

  const startResize = (e: React.PointerEvent) => {
    e.preventDefault()
    const move = (ev: PointerEvent) => setTaskPanel({ width: Math.min(560, Math.max(280, window.innerWidth - ev.clientX)) })
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  if (!showing || (!active.length && tab === 'active' && !history.length)) return null
  const list = tab === 'active' ? active : history
  return (
    <aside style={{ width: taskPanel.width }} className="relative h-full shrink-0 overflow-y-auto border-l border-border bg-panel p-3 max-md:absolute max-md:right-0 max-md:z-20 max-md:!w-[88vw] max-md:shadow-xl">
      <div role="separator" aria-label="Resize panel" onPointerDown={startResize} className="absolute left-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-accent/40 max-md:hidden" />
      <div className="mb-3 flex items-center gap-2">
        <ListChecks size={16} /><h2 className="font-semibold">Tasks</h2>
        <button aria-label="Collapse task panel" className="ml-auto" onClick={() => setTaskPanel({ open: false })}><PanelRightClose size={18} /></button>
      </div>
      <div className="mb-3 flex gap-1 text-xs">
        {(['active', 'history'] as const).map((k) => (
          <button key={k} onClick={() => setTab(k)} className={cn('rounded-full px-3 py-1', tab === k ? 'bg-accent text-accent-fg' : 'border border-border')}>
            {k === 'active' ? `Active (${active.length})` : `History (${history.length})`}
          </button>
        ))}
      </div>
      <div className="space-y-2">
        {list.length === 0 && <p className="text-xs text-muted">{tab === 'active' ? 'No active tasks.' : 'No finished tasks yet.'}</p>}
        {list.map((t) => <TaskItem key={t.id} t={t} now={now} />)}
      </div>
      {tab === 'history' && history.some((t) => t.status === 'failed') && <p className="mt-3 flex items-center gap-1 text-xs text-muted"><TriangleAlert size={12} /> Retry a failed task from its card.</p>}
    </aside>
  )
}

export function Toasts() {
  const { toasts, dismissToast, setActive } = useApp()
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div key={t.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="pointer-events-auto flex items-start gap-2 rounded-xl border border-border bg-panel p-3 text-sm shadow-lg">
            <span className="flex-1">{t.text}{t.threadId && <button className="ml-2 text-accent underline" onClick={() => { setActive(t.threadId!); dismissToast(t.id) }}>Open</button>}</span>
            <button aria-label="Dismiss" onClick={() => dismissToast(t.id)}><X size={14} /></button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
