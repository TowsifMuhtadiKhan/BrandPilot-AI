import { useState } from 'react'
import { Check, FolderPlus, KeyRound, ListChecks, Loader2, ShieldQuestion, Sparkles, TriangleAlert, X } from 'lucide-react'
import type { Card } from '@/ai/cards'
import { isConfigured, validateProvider } from '@/ai/provider'
import { useApp, type Message } from '@/store/useApp'
import { createTask, decideApproval, provideInput, resumeAfterProvider, retryTask, cancelTask } from '@/tasks/engine'
import { ProviderFields } from './ProviderFields'
import { QuickConnectCard } from './ProvidersPanel'
import { VoiceTextarea } from './VoiceTextarea'
import { useChatGPT } from '@/ai/chatgptAuth'

const input = 'w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent'
const btn = 'inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-fg disabled:opacity-50'
const shell = 'my-3 rounded-2xl border border-border bg-panel p-4'

export function ProviderConfigCard({ messageId, threadId, onSaved }: { messageId: string; threadId: string; onSaved?: () => void }) {
  const { provider, setProvider, regenerate } = useApp()
  useChatGPT()
  const [tab, setTab] = useState<'gemini' | 'ollama' | 'custom'>('gemini')
  const [cfg, setCfg] = useState(provider)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const resume = () => {
    if (onSaved) onSaved()
    else void regenerate(threadId)
  }

  const saveCustom = async () => {
    setBusy(true)
    setErr(null)
    const e = await validateProvider(cfg)
    setBusy(false)
    if (e) return setErr(e)
    setProvider(cfg)
    resume()
  }

  return (
    <div className={shell} data-message={messageId}>
      <div className="mb-2 flex flex-wrap items-center gap-2 font-medium">
        <KeyRound size={16} /> Connect a free AI provider to continue
      </div>
      <div className="mb-2 flex flex-wrap gap-1.5 text-xs">
        {([['gemini', 'Google Gemini (Free)'], ['ollama', 'Ollama (Local Free)'], ['custom', 'OpenAI / Custom']] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`rounded-lg border px-2.5 py-1 ${tab === k ? 'border-accent bg-bubble text-fg' : 'border-border text-muted'}`}>{l}</button>
        ))}
      </div>

      {tab === 'gemini' ? (
        <QuickConnectCard providerId="gemini" reason="Google Gemini offers a generous free tier for chat, business strategy, and marketing content. Your request will resume automatically." onConnected={resume} />
      ) : tab === 'ollama' ? (
        <QuickConnectCard providerId="ollama" reason="Run open-source models locally at zero cost. Your request will resume automatically." onConnected={resume} />
      ) : (
        <>
          <ProviderFields cfg={cfg} onChange={setCfg} />
          {err && <p className="mt-2 text-sm text-red-400">Validation failed: {err}</p>}
          <button className={`${btn} mt-3`} disabled={busy || !isConfigured(cfg)} onClick={saveCustom}>
            {busy && <Loader2 size={14} className="animate-spin" />} Validate &amp; continue
          </button>
        </>
      )}
    </div>
  )
}

export function ProjectCreationCard({ card, messageId, index, resolved }: { card: Extract<Card, { type: 'project_creation' }>; messageId: string; index: number; resolved?: string }) {
  const { createProject, newChat, resolveCard } = useApp()
  const [f, setF] = useState({ name: card.name, description: card.description, category: card.category, objectives: card.objectives, language: card.language })
  if (resolved)
    return (
      <div className={`${shell} flex items-center gap-2 text-sm`}><Check size={16} className="text-green-600" /> Project created: <b>{resolved}</b></div>
    )
  const create = () => {
    const id = createProject(f)
    newChat(id)
    resolveCard(messageId, index, f.name)
  }
  return (
    <div className={shell}>
      <div className="mb-3 flex items-center gap-2 font-medium"><FolderPlus size={16} /> Create project</div>
      <div className="grid gap-2">
        <input className={input} placeholder="Project name *" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <VoiceTextarea className={input} rows={2} placeholder="Description" value={f.description} onChange={(description) => setF({ ...f, description })} />
        <div className="grid grid-cols-2 gap-2">
          <input className={input} placeholder="Business category" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} />
          <input className={input} placeholder="Language" value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })} />
        </div>
        <VoiceTextarea className={input} rows={2} placeholder="Objectives" value={f.objectives} onChange={(objectives) => setF({ ...f, objectives })} />
      </div>
      <button className={`${btn} mt-3`} disabled={!f.name.trim()} onClick={create}>Confirm &amp; create</button>
    </div>
  )
}

export function Suggestions({ items }: { items: string[] }) {
  const send = useApp((s) => s.send)
  const busy = useApp((s) => !!s.streamingThreadId)
  return (
    <div className="my-2 flex flex-wrap gap-2">
      {items.map((i) => (
        <button key={i} disabled={busy} onClick={() => send(i)} className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-sm hover:bg-panel disabled:opacity-50">
          <Sparkles size={13} className="text-accent" /> {i}
        </button>
      ))}
    </div>
  )
}

export function TaskPlanCard({ card, messageId, index, threadId, resolved }: { card: Extract<Card, { type: 'task_plan' }>; messageId: string; index: number; threadId: string; resolved?: string }) {
  const resolveCard = useApp((s) => s.resolveCard)
  const [steps, setSteps] = useState(card.steps)
  return (
    <div className={shell}>
      <div className="mb-2 flex items-center gap-2 font-medium"><ListChecks size={16} /> {card.name}</div>
      <ol className="space-y-1 text-sm">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-2">
            <span className="text-muted">{i + 1}.</span>
            <span>{s.title}{s.parallel && <em className="ml-1 text-xs text-muted">(parallel)</em>}{s.approvalBefore && <em className="ml-1 text-xs text-amber-600">(asks approval first)</em>}</span>
            {!resolved && steps.length > 2 && <button aria-label="Remove step" className="ml-auto opacity-50 hover:opacity-100" onClick={() => setSteps(steps.filter((_, j) => j !== i))}><X size={13} /></button>}
          </li>
        ))}
      </ol>
      {resolved ? (
        <p className="mt-3 flex items-center gap-2 text-sm"><Check size={15} className="text-green-600" /> {resolved}. Follow progress in the task panel.</p>
      ) : (
        <button className={`${btn} mt-3`} onClick={() => { createTask(threadId, card.name, steps); resolveCard(messageId, index, 'Plan approved and started') }}>Approve &amp; run</button>
      )}
    </div>
  )
}

/** Chat-thread interactions requested by a running task: config, approval, clarification, error recovery. */
export function TaskRefCard({ m }: { m: Message }) {
  const ref = m.taskRef!
  const task = useApp((s) => s.tasks.find((t) => t.id === ref.taskId))
  const resolveCard = useApp((s) => s.resolveCard)
  const [answer, setAnswer] = useState('')
  if (!task) return null
  const step = task.steps.find((s) => s.id === ref.stepId)
  if (!step) return null
  const done = m.resolved?.[0]
  const finish = (v: string, fn: () => void) => { resolveCard(m.id, 0, v); fn() }

  if (done) return <div className={`${shell} flex items-center gap-2 text-sm`}><Check size={15} className="text-green-600" /> {done} <span className="text-muted">? {task.name}</span></div>

  if (ref.kind === 'provider')
    return <ProviderConfigCard messageId={m.id} threadId={m.threadId} onSaved={() => finish('AI provider connected. Task resumed', () => resumeAfterProvider(task.id, step.id))} />

  if (ref.kind === 'approval')
    return (
      <div className={shell}>
        <div className="mb-1 flex items-center gap-2 font-medium"><ShieldQuestion size={16} /> Approval needed</div>
        <p className="text-sm text-muted">“{task.name}” is paused before: <b className="text-fg">{step.title}</b>. Completed steps are kept.</p>
        <div className="mt-3 flex gap-2">
          <button className={btn} onClick={() => finish('Approved', () => decideApproval(task.id, step.id, true))}>Approve</button>
          <button className="rounded-lg border border-border px-3 py-1.5 text-sm" onClick={() => finish('Rejected. Task cancelled', () => decideApproval(task.id, step.id, false))}>Reject</button>
        </div>
      </div>
    )

  if (ref.kind === 'clarify')
    return (
      <div className={shell}>
        <div className="mb-1 flex items-center gap-2 font-medium"><ShieldQuestion size={16} /> I need a detail to continue</div>
        <p className="mb-2 text-sm">{step.question}</p>
        <VoiceTextarea className={input} rows={2} value={answer} onChange={setAnswer} placeholder="Your answer" />
        <button className={`${btn} mt-2`} disabled={!answer.trim()} onClick={() => finish('Answer sent. Task resumed', () => provideInput(task.id, step.id, answer.trim()))}>Send &amp; resume</button>
      </div>
    )

  return (
    <div className={`${shell} border-red-500/40`}>
      <div className="mb-1 flex items-center gap-2 font-medium"><TriangleAlert size={16} className="text-red-500" /> Step failed</div>
      <p className="text-sm"><b>{step.title}</b>: {step.error}</p>
      <p className="mt-1 text-xs text-muted">Completed steps are preserved and will not be redone.</p>
      <div className="mt-3 flex gap-2">
        <button className={btn} disabled={task.status !== 'failed'} onClick={() => finish('Retry started', () => retryTask(task.id))}>Retry</button>
        <button className="rounded-lg border border-border px-3 py-1.5 text-sm" onClick={() => finish('Task cancelled', () => cancelTask(task.id))}>Cancel task</button>
      </div>
    </div>
  )
}

export function QuestionCard({
  card,
  messageId,
  index,
  resolved,
}: {
  card: Extract<Card, { type: 'question_card' }>
  messageId: string
  index: number
  resolved?: string
}) {
  const send = useApp((s) => s.send)
  const resolveCard = useApp((s) => s.resolveCard)
  const [answers, setAnswers] = useState<Record<number, string>>(() =>
    Object.fromEntries(card.questions.map((q, i) => [i, q.recommended || q.options[0] || ''])),
  )
  const [custom, setCustom] = useState<Record<number, string>>({})
  const [submitted, setSubmitted] = useState(false)

  if (resolved || submitted) {
    return (
      <div className={shell}>
        <div className="flex items-center gap-2 text-xs text-muted">
          <Check size={14} className="text-emerald-400" />
          <span>{resolved || 'Submitted'}</span>
        </div>
      </div>
    )
  }

  const submit = () => {
    setSubmitted(true)
    const summary = card.questions
      .map((q, i) => {
        const val = (custom[i] ?? '').trim() || answers[i] || q.recommended || q.options[0]
        return `${q.question} -> ${val}`
      })
      .join('\n')
    resolveCard(messageId, index, 'Answers submitted')
    void send(summary)
  }

  return (
    <div className={shell}>
      <p className="mb-3 text-sm font-semibold">{card.title}</p>
      <div className="space-y-3.5">
        {card.questions.map((q, i) => (
          <div key={i} className="space-y-1.5">
            <p className="text-xs font-medium text-fg">{q.question}</p>
            <div className="flex flex-wrap gap-1.5">
              {q.options.map((opt) => {
                const isRec = q.recommended && opt === q.recommended
                const active = !(custom[i] ?? '').trim() && answers[i] === opt
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setCustom((c) => ({ ...c, [i]: '' }))
                      setAnswers((a) => ({ ...a, [i]: opt }))
                    }}
                    className={`rounded-full border px-2.5 py-1 text-xs transition ${
                      active
                        ? 'border-accent bg-accent font-medium text-accent-fg'
                        : 'border-border bg-bg text-muted hover:text-fg'
                    }`}
                  >
                    {opt}{isRec ? ' (Recommended)' : ''}
                  </button>
                )
              })}
            </div>
            <input
              className="w-full rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs outline-none focus:border-accent"
              placeholder="Or type your own answer…"
              value={custom[i] ?? ''}
              onChange={(e) => setCustom((c) => ({ ...c, [i]: e.target.value }))}
            />
          </div>
        ))}
      </div>
      <div className="mt-3.5 flex justify-end">
        <button type="button" onClick={submit} className={btn}>
          Submit &amp; Continue
        </button>
      </div>
    </div>
  )
}
