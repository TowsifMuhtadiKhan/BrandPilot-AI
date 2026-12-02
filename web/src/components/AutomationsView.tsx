import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft, Check, GitBranch, Loader2, Maximize2, MessageSquare, Minimize2, Pause, Play,
  Plus, Send, Settings, Share2, Sparkles, Trash2, Workflow, X, Zap,
} from 'lucide-react'
import { useApp } from '@/store/useApp'
import { useAuth } from '@/store/useAuth'
import { isConfigured, streamChat } from '@/ai/provider'
import { askConfirm, askText } from '@/lib/dialog'
import { VoiceTextarea } from './VoiceTextarea'
import type { FbConnection } from './FacebookConnectCard'
import { WorkflowCanvas, type NodeKey } from './WorkflowCanvas'

const WORKFLOW_TEMPLATES = [
  {
    label: 'Daily Facebook Promo',
    name: 'Morning Facebook Promo',
    frequency: 'daily' as const,
    times: ['08:00'],
    includeImage: true,
    prompt: 'Write a short, engaging Facebook post promoting one of our products or services with a clear call to action and 3 relevant hashtags.',
  },
  {
    label: '3× Daily (Morning / Evening / Night)',
    name: '3x Daily Brand Posts',
    frequency: 'daily' as const,
    times: ['08:00', '18:00', '21:30'],
    includeImage: true,
    prompt: 'Write a fresh, engaging Facebook post suited for this time of day promoting our brand, services, or helpful tips with a clear CTA.',
  },
  {
    label: 'Weekly Product Spotlight',
    name: 'Weekly Product Spotlight',
    frequency: 'weekly' as const,
    times: ['10:00'],
    includeImage: true,
    prompt: 'Highlight a key customer benefit of our main offering, include a real-world use case, and end with an invitation to message us.',
  },
]

const TIME_PRESETS = [
  { label: 'Morning', value: '08:00' },
  { label: 'Afternoon', value: '13:00' },
  { label: 'Evening', value: '18:00' },
  { label: 'Night', value: '21:30' },
]

const input = 'w-full rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs outline-none focus:border-muted'

function MultiTimePicker({ times, onChange }: { times: string[]; onChange: (next: string[]) => void }) {
  const [custom, setCustom] = useState('12:00')
  const add = (t: string) => {
    if (!t || times.includes(t)) return
    onChange([...times, t].sort())
  }
  const remove = (t: string) => {
    if (times.length <= 1) return
    onChange(times.filter((x) => x !== t))
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {times.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full border border-border bg-panel px-2.5 py-1 text-[11px] tabular-nums">
            {t}
            {times.length > 1 && (
              <button type="button" aria-label={`Remove ${t}`} onClick={() => remove(t)} className="text-muted hover:text-fg">
                <X size={11} />
              </button>
            )}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-1">
        {TIME_PRESETS.map((p) => (
          <button
            key={p.value}
            type="button"
            disabled={times.includes(p.value)}
            onClick={() => add(p.value)}
            className="rounded-md border border-border px-2 py-1 text-[10px] text-muted hover:bg-bubble hover:text-fg disabled:opacity-40"
          >
            + {p.label} ({p.value})
          </button>
        ))}
      </div>
      <div className="flex gap-1.5">
        <input type="time" className={input} value={custom} onChange={(e) => setCustom(e.target.value)} />
        <button type="button" onClick={() => add(custom)} className="shrink-0 rounded-lg border border-border px-2.5 py-1 text-xs hover:bg-bubble">
          + Add time
        </button>
      </div>
    </div>
  )
}

export function AutomationsView() {
  const {
    automations, projects, provider, toast, createProject, addAutomation, updateAutomation, deleteAutomation,
    runAutomation, decideAutomationRun, publishRunToFacebook, setView, setPanel, setSettingsTab, setActive, selectedAutomationId,
  } = useApp()
  const uid = useAuth((s) => s.user?.id ?? 'guest')
  const containerRef = useRef<HTMLDivElement>(null)
  const [leftPct, setLeftPct] = useState(62)
  const [fullWidth, setFullWidth] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(selectedAutomationId ?? automations[0]?.id ?? null)
  const [building, setBuilding] = useState(automations.length === 0)
  const [buildMode, setBuildMode] = useState<'basic' | 'nodes'>('basic')
  const [selectedNode, setSelectedNode] = useState<NodeKey | null>(null)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiErr, setAiErr] = useState('')
  const [runningId, setRunningId] = useState<string | null>(null)
  const [publishingId, setPublishingId] = useState<string | null>(null)
  const [fb, setFb] = useState<FbConnection>({ connected: false })

  useEffect(() => {
    if (selectedAutomationId) {
      setSelectedId(selectedAutomationId)
      setBuilding(false)
    }
  }, [selectedAutomationId])

  const [form, setForm] = useState({
    name: '',
    projectId: projects[0]?.id ?? '',
    prompt: '',
    frequency: 'daily' as 'daily' | 'weekly' | 'manual',
    times: ['08:00'],
    includeImage: false,
    destination: 'facebook' as 'draft' | 'facebook',
    requireApproval: true,
  })

  useEffect(() => {
    if (!form.projectId && projects[0]?.id) setForm((f) => ({ ...f, projectId: projects[0].id }))
  }, [projects, form.projectId])

  useEffect(() => {
    fetch('/api/social/facebook', { headers: { 'X-User-Id': uid } })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j) setFb(j as FbConnection) })
      .catch(() => {})

    fetch('/api/automations', { headers: { 'X-User-Id': uid } })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.automations?.length) {
          useApp.setState((s) => {
            const byId = new Map<string, typeof s.automations[number]>(j.automations.map((a: typeof s.automations[number]) => [a.id, a]))
            return { automations: s.automations.map((a) => byId.get(a.id) ?? a) }
          })
        }
      })
      .catch(() => {})
  }, [uid])

  const openFacebookSettings = () => {
    setSettingsTab('social')
    setPanel('settings')
  }

  const startResize = (e: React.PointerEvent) => {
    e.preventDefault()
    const move = (ev: PointerEvent) => {
      const rect = containerRef.current?.getBoundingClientRect()
      if (!rect) return
      const pct = ((ev.clientX - rect.left) / rect.width) * 100
      setLeftPct(Math.min(80, Math.max(36, pct)))
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const generateWithAI = async () => {
    const goal = form.prompt.trim()
    if (!goal) return
    if (!isConfigured(provider)) {
      setAiErr('No AI provider connected yet. Connect Gemini / Experiential / Ollama in Settings, or configure manually below.')
      return
    }
    setAiBusy(true)
    setAiErr('')
    const ctl = new AbortController()
    let raw = ''
    try {
      for await (const c of streamChat(
        provider,
        [
          {
            role: 'system',
            content:
              'Convert the user request into a workflow JSON object and output ONLY valid JSON (no markdown fences): {"name":"short title","frequency":"daily|weekly|manual","times":["08:00"],"prompt":"clear instruction for content generation","includeImage":true|false,"requireApproval":true|false,"destination":"facebook|draft"}',
          },
          { role: 'user', content: goal },
        ],
        ctl.signal,
      ))
        raw += c
      const cleaned = raw.replace(/```json|```/g, '').trim()
      const parsed = JSON.parse(cleaned) as Partial<typeof form> & { time?: string }
      const times = Array.isArray(parsed.times) && parsed.times.length
        ? parsed.times.filter((t) => /^\d{2}:\d{2}$/.test(String(t)))
        : parsed.time && /^\d{2}:\d{2}$/.test(parsed.time)
          ? [parsed.time]
          : ['08:00']
      setForm((f) => ({
        ...f,
        name: f.name.trim() || parsed.name || 'Custom Workflow',
        frequency: parsed.frequency === 'weekly' || parsed.frequency === 'manual' ? parsed.frequency : 'daily',
        times: times.length ? times : ['08:00'],
        prompt: parsed.prompt || goal,
        includeImage: Boolean(parsed.includeImage),
        requireApproval: parsed.requireApproval !== false,
        destination: parsed.destination === 'draft' ? 'draft' : 'facebook',
      }))
      toast('Workflow configured from your description! Review Basic Flow or Visual Workflow below.', 'ok')
    } catch (e) {
      setAiErr(`Could not generate workflow: ${(e as Error).message}. You can configure it manually below.`)
    } finally {
      setAiBusy(false)
    }
  }

  const create = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim() || !form.prompt.trim() || !form.projectId) return
    const id = addAutomation({
      name: form.name.trim(),
      projectId: form.projectId,
      prompt: form.prompt.trim(),
      frequency: form.frequency,
      time: form.times[0] ?? '08:00',
      times: form.times,
      includeImage: form.includeImage,
      destination: form.destination,
      requireApproval: form.requireApproval,
      active: true,
    })
    setForm({ name: '', projectId: projects[0]?.id ?? '', prompt: '', frequency: 'daily', times: ['08:00'], includeImage: false, destination: 'facebook', requireApproval: true })
    setBuilding(false)
    setSelectedId(id)
  }

  const triggerRun = async (id: string) => {
    setRunningId(id)
    setSelectedId(id)
    await runAutomation(id)
    setRunningId(null)
  }

  const publish = async (automationId: string, runId: string) => {
    setPublishingId(runId)
    await publishRunToFacebook(automationId, runId)
    setPublishingId(null)
  }

  const activeAuto = automations.find((a) => a.id === selectedId) ?? automations[0] ?? null
  const allRuns = automations.flatMap((a) => a.runs.map((r) => ({ auto: a, run: r }))).sort((a, b) => b.run.at - a.run.at)
  const displayRuns = activeAuto ? activeAuto.runs.map((r) => ({ auto: activeAuto, run: r })) : allRuns
  const selectedProject = projects.find((p) => p.id === form.projectId)

  const nodeTitle: Record<NodeKey, string> = {
    trigger: 'Trigger & Schedule',
    context: 'Project Context',
    ai: 'Generate Content (AI)',
    image: 'AI Visual (Optional)',
    approval: 'Approval Gate',
    outbound: 'Publish Destination',
  }

  return (
    <main className="flex h-full min-w-0 flex-1 flex-col">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border px-4 text-sm">
        <Workflow size={16} />
        <span className="font-semibold">Automations &amp; Workflows</span>
        <span className="text-xs text-muted">({automations.length})</span>
        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => setFullWidth((f) => !f)}
            className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-xs hover:bg-bubble"
          >
            {fullWidth ? <><Minimize2 size={12} /> Show Queue</> : <><Maximize2 size={12} /> Full width</>}
          </button>
          <button onClick={() => setBuilding((b) => !b)} className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1 text-xs font-medium text-accent-fg">
            <Plus size={12} /> {building ? 'Close builder' : 'New workflow'}
          </button>
          <button onClick={() => setView('chat')} className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs hover:bg-bubble">
            <ArrowLeft size={12} /> Back to chat
          </button>
        </div>
      </header>

      {/* Draggable Split Workspace (or 100% full width) */}
      <div ref={containerRef} className="flex flex-1 overflow-hidden max-lg:flex-col">
        {/* LEFT PANE */}
        <section style={{ width: fullWidth ? '100%' : `${leftPct}%` }} className="overflow-y-auto p-4 space-y-4 max-lg:!w-full">
          {building && (
            <form onSubmit={create} className="space-y-4 rounded-2xl border border-border bg-panel p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Build Automation Workflow</h2>
                {automations.length > 0 && (
                  <button type="button" onClick={() => setBuilding(false)} className="text-muted hover:text-fg"><X size={15} /></button>
                )}
              </div>

              {/* Step 1: Project, Name & Description (shared across both Basic & Visual views) */}
              <div className="space-y-3 rounded-xl border border-border bg-bg p-3.5 text-xs">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-muted">1. Project *</label>
                    <div className="flex gap-1.5">
                      {projects.length === 0 ? (
                        <button
                          type="button"
                          onClick={async () => {
                            const n = await askText('Create project', 'Project name')
                            if (n) setForm((f) => ({ ...f, projectId: createProject({ name: n }) }))
                          }}
                          className="w-full rounded-lg border border-dashed border-border py-1.5 text-amber-400 hover:bg-panel"
                        >
                          + Create your first project
                        </button>
                      ) : (
                        <>
                          <select required className={input} value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
                            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                          </select>
                          <button
                            type="button"
                            title="Create new project"
                            onClick={async () => {
                              const n = await askText('Create project', 'Project name')
                              if (n) setForm((f) => ({ ...f, projectId: createProject({ name: n }) }))
                            }}
                            className="shrink-0 rounded-lg border border-border px-2.5 py-1.5 hover:bg-bubble"
                          >
                            + New
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-muted">2. Workflow name *</label>
                    <input required className={input} placeholder="e.g. Morning Facebook Marketing" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <label className="text-muted">3. Describe what this automation should do *</label>
                    <div className="flex flex-wrap gap-1">
                      {WORKFLOW_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.label}
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, name: f.name || tpl.name, frequency: tpl.frequency, times: tpl.times, includeImage: tpl.includeImage, prompt: tpl.prompt }))}
                          className="rounded-md border border-border px-2 py-0.5 text-[10px] text-muted hover:bg-bubble hover:text-fg"
                        >
                          {tpl.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <VoiceTextarea
                    required
                    rows={3}
                    className={input}
                    placeholder="e.g. Every day at 8 AM, 6 PM, and 9:30 PM, write a promotional Facebook post about our services with an AI image and ask for my approval."
                    value={form.prompt}
                    onChange={(prompt) => setForm({ ...form, prompt })}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={aiBusy || !form.prompt.trim()}
                    onClick={() => void generateWithAI()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 font-medium text-accent-fg disabled:opacity-40"
                  >
                    {aiBusy ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                    Auto-configure with AI
                  </button>
                  <span className="text-[11px] text-muted">or configure manually in the tabs below</span>
                </div>
                {aiErr && (
                  <p className="text-amber-400">
                    {aiErr}{' '}
                    <button type="button" onClick={() => { setSettingsTab('providers'); setPanel('settings') }} className="underline">Open Settings</button>
                  </p>
                )}
              </div>

              {/* Step 2: Two clear tabs (Basic Flow vs Visual Workflow) */}
              <div role="tablist" className="flex border-b border-border text-xs">
                {([
                  ['basic', 'Basic Flow (Simple)', <Zap key="bs" size={13} />],
                  ['nodes', 'Visual Workflow (Nodes)', <GitBranch key="nd" size={13} />],
                ] as const).map(([m, label, icon]) => (
                  <button
                    key={m}
                    role="tab"
                    aria-selected={buildMode === m}
                    type="button"
                    onClick={() => setBuildMode(m)}
                    className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-4 py-2 transition ${
                      buildMode === m
                        ? 'border-fg font-semibold text-fg'
                        : 'border-transparent text-muted hover:text-fg'
                    }`}
                  >
                    {icon} {label}
                  </button>
                ))}
              </div>

              {buildMode === 'basic' ? (
                <div className="space-y-3 rounded-xl border border-border bg-bg p-3.5 text-xs">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-muted">When should it run?</label>
                      <select className={`${input} mb-2`} value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value as typeof form.frequency })}>
                        <option value="daily">Daily (one or multiple times per day)</option>
                        <option value="weekly">Weekly</option>
                        <option value="manual">Manual only</option>
                      </select>
                      {form.frequency !== 'manual' && (
                        <MultiTimePicker times={form.times} onChange={(times) => setForm({ ...form, times })} />
                      )}
                    </div>

                    <div className="space-y-3">
                      <div>
                        <label className="mb-1 block text-muted">Where should it publish?</label>
                        <select className={input} value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value as typeof form.destination })}>
                          <option value="facebook">Facebook Page{fb.connected ? ` (${fb.pageName})` : ' (connect in Settings)'}</option>
                          <option value="draft">Save as draft only</option>
                        </select>
                        {form.destination === 'facebook' && !fb.connected && (
                          <button type="button" onClick={openFacebookSettings} className="mt-1 text-[11px] underline text-muted hover:text-fg">
                            Connect Facebook Page in Settings →
                          </button>
                        )}
                      </div>

                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={form.includeImage} onChange={(e) => setForm({ ...form, includeImage: e.target.checked })} />
                        Also generate an AI image (Cloudflare Workers AI)
                      </label>
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={form.requireApproval} onChange={(e) => setForm({ ...form, requireApproval: e.target.checked })} />
                        Require my approval before publishing
                      </label>
                    </div>
                  </div>
                </div>
              ) : (
                <WorkflowCanvas
                  frequency={form.frequency}
                  times={form.times}
                  projectName={selectedProject?.name ?? ''}
                  prompt={form.prompt}
                  includeImage={form.includeImage}
                  requireApproval={form.requireApproval}
                  destination={form.destination}
                  fbPageName={fb.pageName}
                  selected={selectedNode}
                  fullWidth={fullWidth}
                  onToggleFullWidth={() => setFullWidth((f) => !f)}
                  onSelect={(k) => setSelectedNode(k)}
                />
              )}

              <button
                type="submit"
                disabled={!form.projectId || !form.name.trim() || !form.prompt.trim()}
                className="w-full rounded-xl bg-accent py-2.5 text-xs font-medium text-accent-fg disabled:opacity-40"
              >
                {!form.projectId ? 'Create or select a project above to save' : 'Save & activate workflow'}
              </button>
            </form>
          )}

          {/* Far-Right Node Configuration Drawer */}
          {building && buildMode === 'nodes' && selectedNode && (
            <div
              className="fixed inset-0 z-40 flex justify-end bg-black/40"
              onMouseDown={(e) => e.target === e.currentTarget && setSelectedNode(null)}
            >
              <aside
                role="dialog"
                aria-label={nodeTitle[selectedNode]}
                className="flex h-full w-full max-w-sm flex-col border-l border-border bg-panel p-5 shadow-2xl"
              >
                <div className="flex items-center justify-between border-b border-border pb-3">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Configure Node</p>
                    <h3 className="text-sm font-semibold">{nodeTitle[selectedNode]}</h3>
                  </div>
                  <button type="button" aria-label="Close node drawer" onClick={() => setSelectedNode(null)} className="rounded-lg p-1 text-muted hover:bg-bubble hover:text-fg">
                    <X size={16} />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto py-4 text-xs space-y-3">
                  {selectedNode === 'trigger' && (
                    <div className="space-y-3">
                      <label className="block text-[11px] text-muted">Frequency</label>
                      <select className={input} value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value as typeof form.frequency })}>
                        <option value="daily">Daily (one or multiple times)</option>
                        <option value="weekly">Weekly</option>
                        <option value="manual">Manual trigger only</option>
                      </select>
                      {form.frequency !== 'manual' && (
                        <>
                          <label className="block text-[11px] text-muted">Run times (add Morning, Evening, Night…)</label>
                          <MultiTimePicker times={form.times} onChange={(times) => setForm({ ...form, times })} />
                        </>
                      )}
                    </div>
                  )}

                  {selectedNode === 'context' && (
                    projects.length === 0 ? (
                      <button
                        type="button"
                        onClick={async () => {
                          const n = await askText('Create project for this workflow', 'Project name')
                          if (n) setForm((f) => ({ ...f, projectId: createProject({ name: n }) }))
                        }}
                        className="w-full rounded-lg border border-dashed border-border py-2.5 text-xs text-fg hover:bg-bg"
                      >
                        + Create your first project
                      </button>
                    ) : (
                      <div className="space-y-2">
                        <label className="block text-[11px] text-muted">Project</label>
                        <select className={input} value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
                          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                        <p className="text-[11px] text-muted">Automatically loads this project&apos;s Instructions, Assets &amp; Brand files.</p>
                      </div>
                    )
                  )}

                  {selectedNode === 'ai' && (
                    <div className="space-y-2">
                      <label className="block text-[11px] text-muted">Content prompt (type or dictate)</label>
                      <VoiceTextarea
                        rows={6}
                        className={input}
                        placeholder="Prompt or dictate what to generate each run…"
                        value={form.prompt}
                        onChange={(prompt) => setForm({ ...form, prompt })}
                      />
                    </div>
                  )}

                  {selectedNode === 'image' && (
                    <label className="flex items-start gap-2 rounded-xl border border-border bg-bg p-3">
                      <input type="checkbox" className="mt-0.5" checked={form.includeImage} onChange={(e) => setForm({ ...form, includeImage: e.target.checked })} />
                      <span>Generate a matching AI image via Cloudflare Workers AI for each run</span>
                    </label>
                  )}

                  {selectedNode === 'approval' && (
                    <label className="flex items-start gap-2 rounded-xl border border-border bg-bg p-3">
                      <input type="checkbox" className="mt-0.5" checked={form.requireApproval} onChange={(e) => setForm({ ...form, requireApproval: e.target.checked })} />
                      <span>Require my approval in the Publishing Queue before posting to Facebook</span>
                    </label>
                  )}

                  {selectedNode === 'outbound' && (
                    <div className="space-y-2">
                      <label className="block text-[11px] text-muted">Destination</label>
                      <select className={input} value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value as typeof form.destination })}>
                        <option value="facebook">Facebook Page{fb.connected ? ` (${fb.pageName})` : ' (connect in Settings)'}</option>
                        <option value="draft">Save as draft only</option>
                      </select>
                      {form.destination === 'facebook' && !fb.connected && (
                        <button type="button" onClick={() => { setSelectedNode(null); openFacebookSettings() }} className="text-[11px] underline text-muted hover:text-fg">
                          Connect Facebook Page in Settings →
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-border pt-3 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      const order: NodeKey[] = ['trigger', 'context', 'ai', 'image', 'approval', 'outbound']
                      const next = order[(order.indexOf(selectedNode) + 1) % order.length]
                      setSelectedNode(next)
                    }}
                    className="rounded-lg border border-border px-3 py-1.5 text-muted hover:bg-bubble hover:text-fg"
                  >
                    Next node →
                  </button>
                  <button type="button" onClick={() => setSelectedNode(null)} className="rounded-lg bg-accent px-4 py-1.5 font-medium text-accent-fg">
                    Done
                  </button>
                </div>
              </aside>
            </div>
          )}

          {/* Saved Workflows */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted">Your Workflows</h3>
            {automations.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted">
                No workflows saved yet. Build one above to get started.
              </p>
            ) : (
              automations.map((a) => {
                const proj = projects.find((p) => p.id === a.projectId)
                const isSel = activeAuto?.id === a.id
                const isRunning = runningId === a.id
                const slots = a.times?.length ? a.times : [a.time]
                return (
                  <div
                    key={a.id}
                    onClick={() => setSelectedId(a.id)}
                    className={`cursor-pointer rounded-2xl border p-3.5 transition ${isSel ? 'border-accent bg-panel' : 'border-border bg-panel/50 hover:border-muted'}`}
                  >
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold">{a.name}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${a.active ? 'bg-emerald-500/15 text-emerald-400' : 'bg-bubble text-muted'}`}>
                            {a.active ? 'Active' : 'Paused'}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-muted">{a.prompt}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] text-muted">
                          <span className="rounded bg-bg px-1.5 py-0.5">{a.frequency === 'manual' ? 'Manual' : `${a.frequency} ${slots.join(', ')}`}</span>
                          <span>→</span>
                          <span className="rounded bg-bg px-1.5 py-0.5">{proj ? proj.name : 'General'}</span>
                          <span>→</span>
                          <span className="rounded bg-bg px-1.5 py-0.5">AI{a.includeImage ? ' + Image' : ''}</span>
                          <span>→</span>
                          <span className="rounded bg-bg px-1.5 py-0.5">{a.requireApproval ? 'Approval' : 'Auto'}</span>
                          <span>→</span>
                          <span className="rounded bg-bg px-1.5 py-0.5">{a.destination === 'facebook' ? 'Facebook' : 'Draft'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        disabled={isRunning}
                        onClick={() => void triggerRun(a.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[11px] font-medium text-accent-fg disabled:opacity-40"
                      >
                        {isRunning ? <Loader2 size={11} className="animate-spin" /> : <Play size={11} />} Run now
                      </button>
                      <button
                        onClick={() => updateAutomation(a.id, { active: !a.active })}
                        className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[11px] hover:bg-bubble"
                      >
                        {a.active ? <><Pause size={11} /> Pause</> : <><Play size={11} /> Resume</>}
                      </button>
                      {a.threadId && (
                        <button
                          onClick={() => setActive(a.threadId!)}
                          className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[11px] hover:bg-bubble"
                        >
                          <MessageSquare size={11} /> Project chat
                        </button>
                      )}
                      <button
                        aria-label={`Delete ${a.name}`}
                        onClick={async () => { if (await askConfirm(`Delete workflow "${a.name}"?`)) deleteAutomation(a.id) }}
                        className="ml-auto inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] text-red-400 hover:bg-bubble"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </section>

        {!fullWidth && (
          <>
            {/* DRAGGABLE RESIZE HANDLE */}
            <div
              role="separator"
              aria-label="Resize workflow panel"
              onPointerDown={startResize}
              className="w-1.5 shrink-0 cursor-col-resize bg-border/60 transition hover:bg-muted max-lg:hidden"
            />

            {/* RIGHT PANE: Facebook Publishing & Execution Queue */}
            <section style={{ width: `${100 - leftPct}%` }} className="overflow-y-auto bg-side/40 p-4 space-y-4 max-lg:!w-full">
              <div className="rounded-2xl border border-border bg-panel p-3.5 text-xs">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-bg text-[#1877F2]">
                    <Share2 size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">Facebook Publishing</p>
                    <p className="truncate text-[11px] text-muted">
                      {fb.connected ? `Connected to ${fb.pageName} (ID ${fb.pageId})` : 'No Facebook Page connected yet'}
                    </p>
                  </div>
                  <button
                    onClick={openFacebookSettings}
                    className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-[11px] hover:bg-bubble"
                  >
                    <Settings size={11} /> {fb.connected ? 'Manage' : 'Connect in Settings'}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <h3 className="text-xs font-medium uppercase tracking-wide text-muted">
                  {activeAuto ? `Publishing Queue · ${activeAuto.name}` : 'Publishing Queue'}
                </h3>
                <span className="text-[11px] text-muted">{displayRuns.length} run{displayRuns.length === 1 ? '' : 's'}</span>
              </div>

              {displayRuns.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border p-8 text-center text-xs text-muted">
                  Click <b>Run now</b> on any workflow on the left (or wait for its scheduled trigger) to see generated posts here ready to approve &amp; publish to Facebook.
                </div>
              ) : (
                <div className="space-y-3">
                  {displayRuns.map(({ auto, run }) => (
                    <div key={run.id} className="rounded-2xl border border-border bg-panel p-3.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-fg">{auto.name}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          run.status === 'failed' ? 'bg-red-500/15 text-red-400'
                          : run.status === 'pending_approval' ? 'bg-amber-500/15 text-amber-400'
                          : run.status === 'rejected' ? 'bg-bubble text-muted'
                          : 'bg-emerald-500/15 text-emerald-400'
                        }`}>
                          {run.status.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted">{new Date(run.at).toLocaleString()}</p>

                      {run.error && <p className="mt-2 text-red-400">{run.error}</p>}
                      {run.imageDataUrl && (
                        <img src={run.imageDataUrl} alt="Generated post visual" className="mt-2.5 max-h-56 w-full rounded-xl border border-border object-cover" />
                      )}
                      {run.output && (
                        <pre className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap rounded-xl bg-bg p-3 font-sans text-xs leading-relaxed text-fg">{run.output}</pre>
                      )}

                      {run.postId && (
                        <p className="mt-2 text-[11px] text-emerald-400">
                          Published to Facebook · Post ID: <code>{run.postId}</code>
                        </p>
                      )}

                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {run.status === 'pending_approval' && (
                          <>
                            <button onClick={() => decideAutomationRun(auto.id, run.id, true)} className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[11px] font-medium text-accent-fg">
                              <Check size={11} /> Approve
                            </button>
                            <button onClick={() => decideAutomationRun(auto.id, run.id, false)} className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[11px] hover:bg-bubble">
                              <X size={11} /> Reject
                            </button>
                          </>
                        )}
                        {run.output && (run.status === 'approved' || run.status === 'completed') && (
                          fb.connected ? (
                            <button
                              disabled={publishingId === run.id}
                              onClick={() => void publish(auto.id, run.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#1877F2] px-3 py-1 text-[11px] font-medium text-white disabled:opacity-40"
                            >
                              {publishingId === run.id ? <Loader2 size={11} className="animate-spin" /> : <Send size={11} />} Publish to Facebook
                            </button>
                          ) : (
                            <button onClick={openFacebookSettings} className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[11px] text-muted hover:text-fg">
                              <Settings size={11} /> Connect Facebook in Settings to publish
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  )
}
