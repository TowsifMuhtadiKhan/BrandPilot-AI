import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Ban, CheckCircle2, ChevronRight, CircleDashed, FolderOpen, Library, Loader2, Pause, PanelRightClose, Play, RotateCcw, Server, ShieldQuestion, Terminal, TriangleAlert, Workflow, X, XCircle } from 'lucide-react'
import { useApp } from '@/store/useApp'
import { parseSegments } from '@/ai/cards'
import { QuestionCard } from './Cards'
import { elapsedOf, isActive, progressOf, type Task, type TaskStatus } from '@/tasks/types'
import { cancelTask, pauseTask, resumeTask, retryTask } from '@/tasks/engine'
import { cn } from '@/lib/utils'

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
  const [open, setOpen] = useState(false)
  const { setActive, threads } = useApp()
  const thread = threads.find((x) => x.id === t.threadId)
  const current = t.steps.find((s) => s.status === 'in_progress') ?? t.steps.find((s) => ['waiting_input', 'waiting_approval', 'failed'].includes(s.status)) ?? t.steps.find((s) => s.status === 'queued')
  const ctl = 'rounded-md border border-border px-2 py-1 text-[11px] hover:bg-bubble inline-flex items-center gap-1'
  return (
    <div className="rounded-xl border border-border/80 bg-bg px-2.5 py-2 text-xs">
      <button className="flex w-full items-center gap-2 text-left" onClick={() => setOpen(!open)}>
        <Terminal size={12} className="shrink-0 text-muted" />
        <span className="min-w-0 flex-1 truncate font-medium text-fg">{t.name}</span>
        <StatusIcon s={t.status} size={12} />
        <span className="tabular-nums text-[10px] text-muted">{fmt(elapsedOf(t, now))}</span>
      </button>
      {t.status === 'in_progress' && <div className="mt-1.5"><Bar t={t} /></div>}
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
  const { tasks, taskPanel, setTaskPanel, setView, setPanel, setSettingsTab, projects, threads, messages, queuedMessages, removeQueuedMessage, activeThreadId } = useApp()
  const [tab, setTab] = useState<'active' | 'history'>('active')
  const threadTasks = tasks.filter((t) => !activeThreadId || t.threadId === activeThreadId)
  const active = threadTasks.filter(isActive)
  const history = threadTasks.filter((t) => !isActive(t))
  const now = useNow(active.some((t) => t.status === 'in_progress'))
  const showing = taskPanel.open
  const thread = threads.find((t) => t.id === activeThreadId)
  const project = projects.find((p) => p.id === thread?.projectId)
  const threadQueued = queuedMessages.filter((q) => !activeThreadId || q.threadId === activeThreadId)
  const lastAssistant = [...messages]
    .filter((m) => m.threadId === activeThreadId && m.role === 'assistant')
    .sort((a, b) => a.createdAt - b.createdAt)
    .at(-1)
  const pendingQuestionSeg = lastAssistant
    ? parseSegments(lastAssistant.content).find(
        (seg): seg is { kind: 'card'; card: Extract<import('@/ai/cards').Card, { type: 'question_card' }>; index: number } =>
          seg.kind === 'card' && seg.card.type === 'question_card' && !lastAssistant.resolved?.[seg.index],
      )
    : undefined

  const startResize = (e: React.PointerEvent) => {
    e.preventDefault()
    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'col-resize'
    const move = (ev: PointerEvent) => setTaskPanel({ width: Math.min(560, Math.max(260, window.innerWidth - ev.clientX)) })
    const up = () => {
      document.body.style.userSelect = ''
      document.body.style.cursor = ''
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  if (!showing) return null
  const list = tab === 'active' ? active : history
  return (
    <aside style={{ width: taskPanel.width }} className="relative m-2 ml-0 mt-0 h-[calc(100%-8px)] shrink-0 overflow-y-auto rounded-xl bg-side p-3 max-md:absolute max-md:right-0 max-md:z-20 max-md:!w-[88vw] max-md:shadow-xl">
      <div role="separator" aria-label="Resize panel" title="Drag to resize" onPointerDown={startResize} className="absolute left-0 top-0 z-20 h-full w-2 cursor-col-resize rounded-l-xl hover:bg-accent/25 max-md:hidden" />

      {pendingQuestionSeg && lastAssistant && (
        <div className="mb-3">
          <QuestionCard
            card={pendingQuestionSeg.card}
            messageId={lastAssistant.id}
            index={pendingQuestionSeg.index}
            resolved={lastAssistant.resolved?.[pendingQuestionSeg.index]}
          />
        </div>
      )}

      {threadQueued.length > 0 && (
        <div className="mb-3 rounded-xl border border-border bg-bg p-2.5 text-xs">
          <p className="mb-1.5 font-semibold text-fg">Queued Messages ({threadQueued.length})</p>
          <div className="space-y-1">
            {threadQueued.map((q) => (
              <div key={q.id} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-panel px-2 py-1">
                <span className="truncate text-fg">{q.text || 'Image message'}</span>
                <button type="button" onClick={() => removeQueuedMessage(q.id)} className="text-muted hover:text-red-400" aria-label="Remove queued message">
                  <X size={11} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Overview Card (matching reference right-side drawer) */}
      <div className="mb-3 rounded-xl border border-border bg-bg p-2.5 text-xs">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-semibold text-fg">Overview</span>
          <button aria-label="Collapse right panel" onClick={() => setTaskPanel({ open: false })} className="text-muted hover:text-fg">
            <PanelRightClose size={15} />
          </button>
        </div>
        <div className="space-y-1">
          <button
            onClick={() => setView('assets')}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-muted hover:bg-bubble hover:text-fg"
          >
            <Library size={13} />
            <span className="flex-1">Brand Assets</span>
            <ChevronRight size={12} />
          </button>
          <button
            onClick={() => setView('automations')}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-muted hover:bg-bubble hover:text-fg"
          >
            <Workflow size={13} />
            <span className="flex-1">Automations</span>
            <ChevronRight size={12} />
          </button>
          <button
            onClick={() => {
              setSettingsTab('providers')
              setPanel('settings')
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-muted hover:bg-bubble hover:text-fg"
          >
            <Server size={13} />
            <span className="flex-1">AI Providers</span>
            <ChevronRight size={12} />
          </button>
          {project && (
            <button
              onClick={() => setPanel('project')}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-muted hover:bg-bubble hover:text-fg"
            >
              <FolderOpen size={13} />
              <span className="flex-1 truncate">{project.name}</span>
              <ChevronRight size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Background Tasks Section */}
      <div className="mb-2 flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-fg">
          <Terminal size={13} className="text-muted" />
          <span>Background Tasks</span>
          <span className="text-[11px] font-normal text-muted">{threadTasks.length}</span>
        </div>
        <div className="flex gap-1 text-[11px]">
          {(['active', 'history'] as const).map((k) => (
            <button key={k} onClick={() => setTab(k)} className={cn('rounded-md px-2 py-0.5', tab === k ? 'bg-bubble font-medium text-fg' : 'text-muted hover:text-fg')}>
              {k === 'active' ? `Active (${active.length})` : `Done (${history.length})`}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        {list.length === 0 && (
          <p className="rounded-xl border border-border/60 bg-bg p-3 text-xs text-muted">
            {tab === 'active' ? 'No active background tasks.' : 'No finished tasks yet.'}
          </p>
        )}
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
