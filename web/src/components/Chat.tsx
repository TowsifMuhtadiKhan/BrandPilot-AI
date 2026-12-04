import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { motion } from 'framer-motion'
import { ArrowUp, ChevronDown, ChevronRight, Copy, FolderCog, Headphones, Loader2, Mic, PanelLeftOpen, Pencil, Plus, RefreshCw, Square, Volume2, VolumeX, X } from 'lucide-react'
import { VoiceBar, speak, stopSpeaking, speechSupported, ttsSupported } from '@/lib/voice'
import { StatusIcon, TaskPill, fmt } from './TaskPanel'
import { isActive, elapsedOf } from '@/tasks/types'
import { parseSegments } from '@/ai/cards'
import { useApp, type Message } from '@/store/useApp'
import { PROVIDERS, useProviders } from '@/ai/providers'
import { routeProvider } from '@/ai/router'
import { ProviderLogo } from './ProviderLogo'
import { ProjectCreationCard, ProviderConfigCard, QuestionCard, Suggestions, TaskPlanCard, TaskRefCard } from './Cards'
import { PosterStudioCard } from './PosterCard'

const STARTERS = [
  'Give me five online business ideas for Bangladesh.',
  'Help me create a project for my software company.',
  'Create a branded promotional poster for my business.',
  'Suggest a social media content strategy for one week.',
]

function InlineProgressChecklist({ threadId, streaming, last }: { threadId: string; streaming: boolean; last: boolean }) {
  const tasks = useApp((s) => s.tasks)
  const setTaskPanel = useApp((s) => s.setTaskPanel)
  const [open, setOpen] = useState(true)
  const [now, setNow] = useState(Date.now())
  const threadTasks = tasks.filter((t) => t.threadId === threadId && isActive(t))
  const lead = threadTasks[0]

  useEffect(() => {
    if (!streaming && !lead) return
    const i = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(i)
  }, [streaming, lead])

  if (!lead && !(streaming && last)) return null
  const currentStep = lead?.steps.find((s) => s.status === 'in_progress') ?? lead?.steps.find((s) => s.status === 'queued')

  return (
    <div className="my-2.5 space-y-2">
      {streaming && last && (
        <div className="flex items-center gap-2 text-xs text-muted">
          <Loader2 size={12} className="animate-spin" />
          <span>Thinking &amp; running checks…</span>
        </div>
      )}
      {lead && (
        <div className="rounded-xl border border-border bg-panel p-3 text-xs">
          <button
            type="button"
            onClick={() => setOpen(!open)}
            className="flex w-full items-center gap-2 text-left font-medium text-fg"
          >
            <StatusIcon s={lead.status} size={13} />
            <span className="min-w-0 flex-1 truncate">{lead.name}</span>
            <span className="tabular-nums text-[11px] text-muted">{fmt(elapsedOf(lead, now))}</span>
            {open ? <ChevronDown size={13} className="text-muted" /> : <ChevronRight size={13} className="text-muted" />}
          </button>
          {open && (
            <ul className="mt-2.5 space-y-1.5 border-t border-border/60 pt-2">
              {lead.steps.map((st) => (
                <li key={st.id} className="flex items-center gap-2 text-[12px]">
                  <StatusIcon s={st.status} size={12} />
                  <span className={st.status === 'queued' ? 'text-muted' : 'text-fg'}>{st.title}</span>
                </li>
              ))}
            </ul>
          )}
          {currentStep && (
            <button
              type="button"
              onClick={() => setTaskPanel({ open: true })}
              className="mt-2 flex items-center gap-1.5 text-[11px] text-muted hover:text-fg"
            >
              <span>Running {currentStep.title}</span>
              <span className="tabular-nums">{fmt(elapsedOf(lead, now))}</span>
              <ChevronRight size={11} />
            </button>
          )}
        </div>
      )}
    </div>
  )
}

const Bubble = memo(function Bubble({ m, last, defaultLogo, projectId }: { m: Message; last: boolean; defaultLogo?: string | null; projectId?: string | null }) {
  const editMessage = useApp((s) => s.editMessage)
  const regenerate = useApp((s) => s.regenerate)
  const streaming = useApp((s) => s.streamingThreadId === m.threadId)
  const voiceLang = useApp((s) => s.prefs.voiceLang)
  const toast = useApp((s) => s.toast)
  const [speaking, setSpeaking] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(m.content)

  if (m.role === 'user')
    return (
      <div className="group flex justify-end">
        {editing ? (
          <div className="w-full max-w-[85%]">
            <textarea className="w-full rounded-xl border border-border bg-bg p-3 text-sm" rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <div className="mt-1 flex justify-end gap-2 text-sm">
              <button onClick={() => setEditing(false)}>Cancel</button>
              <button className="font-medium text-accent" onClick={() => { setEditing(false); editMessage(m.id, draft) }}>Save &amp; resend</button>
            </div>
          </div>
        ) : (
          <>
            <button aria-label="Edit message" disabled={streaming} onClick={() => { setDraft(m.content); setEditing(true) }} className="mr-2 self-center opacity-0 transition group-hover:opacity-60"><Pencil size={14} /></button>
            <div className="max-w-[85%] space-y-2 rounded-3xl bg-bubble px-4 py-2.5 text-[15px]">
              {m.images && m.images.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {m.images.map((src, idx) => (
                    <img key={idx} src={src} alt="Attached" className="max-h-56 rounded-xl border border-border object-contain" />
                  ))}
                </div>
              )}
              {m.content && <div className="whitespace-pre-wrap">{m.content}</div>}
            </div>
          </>
        )}
      </div>
    )

  return (
    <div className="group">
      {m.taskRef && <TaskRefCard m={m} />}
      {m.needs === 'provider' && <ProviderConfigCard messageId={m.id} threadId={m.threadId} />}
      <div className="prose-bp text-[15px]">
        {parseSegments(m.content).map((seg, i) =>
          seg.kind === 'text' ? (
            <ReactMarkdown key={i} remarkPlugins={[remarkGfm]}>{seg.text}</ReactMarkdown>
          ) : seg.card.type === 'project_creation' ? (
            <ProjectCreationCard key={i} card={seg.card} messageId={m.id} index={seg.index} resolved={m.resolved?.[seg.index]} />
          ) : seg.card.type === 'task_plan' ? (
            <TaskPlanCard key={i} card={seg.card} messageId={m.id} index={seg.index} threadId={m.threadId} resolved={m.resolved?.[seg.index]} />
          ) : seg.card.type === 'poster_studio' ? (
            <PosterStudioCard key={i} card={seg.card} draftId={`${m.id}-${i}`} threadId={m.threadId} createdAt={m.createdAt} defaultLogo={defaultLogo} projectId={projectId} />
          ) : seg.card.type === 'question_card' ? (
            <QuestionCard key={i} card={seg.card} messageId={m.id} index={seg.index} resolved={m.resolved?.[seg.index]} />
          ) : (
            <Suggestions key={i} items={seg.card.items} />
          ),
        )}
        {streaming && last && !m.content && <span className="text-muted">Thinking…</span>}
      </div>
      {last && <InlineProgressChecklist threadId={m.threadId} streaming={streaming} last={last} />}
      {m.error && (
        <div className="my-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm">
          <b>Request failed.</b> {m.error}
          <button className="ml-3 underline" onClick={() => regenerate(m.threadId)}>Retry</button>
        </div>
      )}
      {m.content && !streaming && (
        <div className="mt-1 flex gap-3 text-muted opacity-0 transition group-hover:opacity-100">
          <button aria-label="Copy" onClick={() => navigator.clipboard.writeText(m.content)}><Copy size={14} /></button>
          <button aria-label="Regenerate" onClick={() => regenerate(m.threadId)}><RefreshCw size={14} /></button>
          {ttsSupported && <button aria-label={speaking ? 'Stop reading' : 'Read aloud'} onClick={() => { if (speaking) { stopSpeaking(); setSpeaking(false) } else { const err = speak(m.content, voiceLang, () => setSpeaking(false)); if (err) toast(err, 'warn'); else setSpeaking(true) } }}>{speaking ? <VolumeX size={14} /> : <Volume2 size={14} />}</button>}
        </div>
      )}
    </div>
  )
})

function formatModelName(id: string): { label: string; badge?: string } {
  const clean = id
    .replace(/-latest$/i, '')
    .replace(/-preview$/i, '')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
  const badge = /lite/i.test(id) ? 'Lite' : /pro|opus/i.test(id) ? 'Pro' : /flash|sonnet|haiku/i.test(id) ? 'Fast' : undefined
  return { label: clean, badge }
}

function readImageDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read image'))
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const max = 1400
        const scale = Math.min(1, max / Math.max(img.width, img.height))
        const w = Math.round(img.width * scale)
        const h = Math.round(img.height * scale)
        const c = document.createElement('canvas')
        c.width = w
        c.height = h
        c.getContext('2d')!.drawImage(img, 0, 0, w, h)
        resolve(c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.88))
      }
      img.onerror = () => resolve(String(reader.result))
      img.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

export function Chat() {
  const activeThreadId = useApp((s) => s.activeThreadId)
  const threads = useApp((s) => s.threads)
  const projects = useApp((s) => s.projects)
  const messages = useApp((s) => s.messages)
  const assets = useApp((s) => s.assets)
  const composerImages = useApp((s) => s.composerImages)
  const setComposerImages = useApp((s) => s.setComposerImages)
  const queuedMessages = useApp((s) => s.queuedMessages)
  const removeQueuedMessage = useApp((s) => s.removeQueuedMessage)
  const send = useApp((s) => s.send)
  const stop = useApp((s) => s.stop)
  const streaming = useApp((s) => !!s.streamingThreadId)
  const sidebarOpen = useApp((s) => s.sidebarOpen)
  const toggleSidebar = useApp((s) => s.toggleSidebar)
  const setPanel = useApp((s) => s.setPanel)
  const prefs = useApp((s) => s.prefs)
  const setPrefs = useApp((s) => s.setPrefs)
  const toast = useApp((s) => s.toast)
  const summaries = useProviders((s) => s.summaries)
  const freeOnly = useProviders((s) => s.freeOnly)
  const setPreferredChat = useProviders((s) => s.setPreferredChat)
  const connect = useProviders((s) => s.connect)
  const [text, setText] = useState('')
  const [recording, setRecording] = useState(false)
  const [modelMenu, setModelMenu] = useState(false)
  const [modelSearch, setModelSearch] = useState('')
  const activeRoute = routeProvider('chat')
  const endRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickToBottomRef = useRef(true)
  const imgInput = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const modelMenuRef = useRef<HTMLDivElement>(null)
  const awaitingReply = useRef(false)

  useEffect(() => {
    if (!modelMenu) return
    const onDown = (e: MouseEvent) => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(e.target as Node)) setModelMenu(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setModelMenu(false) }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [modelMenu])
  const thread = useMemo(() => threads.find((t) => t.id === activeThreadId), [threads, activeThreadId])
  const project = useMemo(() => projects.find((p) => p.id === thread?.projectId), [projects, thread?.projectId])
  const msgs = useMemo(
    () => messages.filter((m) => m.threadId === activeThreadId).sort((a, b) => a.createdAt - b.createdAt),
    [messages, activeThreadId],
  )
  const images = composerImages
  const setImages = (fn: string[] | ((prev: string[]) => string[])) =>
    setComposerImages(typeof fn === 'function' ? fn(useApp.getState().composerImages) : fn)

  // Latest image pasted/attached in this thread, or saved logo for this project
  const threadLogo = useMemo(
    () =>
      [...msgs].reverse().find((m) => m.role === 'user' && m.images?.length)?.images?.[0] ??
      assets.find((a) => a.kind === 'logo' && a.projectId === (project?.id ?? null))?.dataUrl ??
      assets.find((a) => a.kind === 'logo')?.dataUrl ??
      null,
    [msgs, assets, project?.id],
  )

  // Snap immediately to bottom when switching threads (no top-to-bottom fly-through).
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    stickToBottomRef.current = true
    el.scrollTop = el.scrollHeight
  }, [activeThreadId])

  // During streaming or new messages, only follow bottom if user hasn't scrolled up.
  useEffect(() => {
    const el = scrollRef.current
    if (!el || !stickToBottomRef.current) return
    el.scrollTop = el.scrollHeight
  }, [msgs.length, msgs.at(-1)?.content.length, streaming])

  // Auto-grow composer textarea up to ~4 lines (108px), then scroll.
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(108, Math.max(36, el.scrollHeight))}px`
  }, [text])

  const attachImages = async (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith('image/')).slice(0, 4 - images.length)
    if (!imgs.length) return
    const urls = await Promise.all(imgs.map(readImageDataUrl))
    setImages((prev) => [...prev, ...urls].slice(0, 4))
  }

  const onPaste = (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items ?? [])
    const files = items.filter((i) => i.type.startsWith('image/')).map((i) => i.getAsFile()).filter((f): f is File => !!f)
    if (files.length) {
      e.preventDefault()
      void attachImages(files)
    }
  }

  const submit = (v = text) => {
    v = v.trim()
    if (!v && images.length === 0) return
    stickToBottomRef.current = true
    const imgs = images
    setText('')
    setImages([])
    void send(v, imgs)
  }

  // Hands-free / auto-read: when a reply finishes streaming, read it aloud, then (hands-free) listen again.
  const wasStreaming = useRef(false)
  useEffect(() => {
    if (streaming) { wasStreaming.current = true; return }
    if (!wasStreaming.current) return
    wasStreaming.current = false
    const last = useApp.getState().messages.filter((m) => m.threadId === activeThreadId).sort((a, b) => a.createdAt - b.createdAt).at(-1)
    const hf = prefs.handsFree && awaitingReply.current
    awaitingReply.current = false
    if (!last || last.role !== 'assistant' || last.error || !last.content) {
      if (hf) { setPrefs({ handsFree: false }); toast('Hands-free mode stopped: the reply needs your attention.', 'warn') }
      return
    }
    if (hf || prefs.autoRead) {
      const err = speak(last.content, prefs.voiceLang, () => { if (hf && useApp.getState().prefs.handsFree) setRecording(true) })
      if (err) { toast(err, 'warn'); if (hf) setRecording(true) }
    } else if (hf) setRecording(true)
  }, [streaming]) // eslint-disable-line react-hooks/exhaustive-deps

  const startMic = () => { stopSpeaking(); setRecording(true) }
  const toggleHandsFree = () => {
    const on = !prefs.handsFree
    setPrefs({ handsFree: on })
    if (on) startMic(); else { setRecording(false); stopSpeaking() }
  }
  const micOk = speechSupported

  const userTurns = useMemo(() => msgs.filter((m) => m.role === 'user'), [msgs])

  return (
    <main className="relative flex h-full min-w-0 flex-1 flex-col">
      {userTurns.length > 1 && (
        <nav aria-label="Conversation turns" className="absolute left-3 top-1/2 z-10 flex -translate-y-1/2 flex-col items-center gap-1.5 max-md:hidden">
          {userTurns.map((u, idx) => {
            const isLast = idx === userTurns.length - 1
            return (
              <button
                key={u.id}
                type="button"
                title={u.content.slice(0, 60) || 'Turn'}
                onClick={() => document.getElementById(`turn-${u.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                className={
                  isLast
                    ? 'h-1.5 w-1.5 rounded-full bg-fg transition hover:scale-125'
                    : 'h-2.5 w-1 rounded-full bg-muted/35 transition hover:bg-muted'
                }
              />
            )
          })}
        </nav>
      )}
      <header className="flex h-12 items-center gap-2 px-3 text-sm">
        {!sidebarOpen && <button aria-label="Open sidebar" onClick={toggleSidebar}><PanelLeftOpen size={18} /></button>}
        <span className="truncate font-medium">{project ? `${project.name} / ` : ''}{thread?.title ?? 'BrandPilot AI'}</span>
        <div className="ml-auto flex items-center gap-3">
          <TaskPill />
          {project && (
            <button aria-label="Project settings" className="text-muted hover:text-fg" onClick={() => setPanel('project')}><FolderCog size={18} /></button>
          )}
        </div>
      </header>

      <div
        ref={scrollRef}
        onScroll={() => {
          const el = scrollRef.current
          if (!el) return
          stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120
        }}
        className="flex-1 overflow-y-auto"
      >
        {msgs.length === 0 ? (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center px-4 text-center">
            <h1 className="mb-6 text-3xl font-semibold tracking-tight">What would you like to create or automate today?</h1>
            <div className="grid w-full gap-2 sm:grid-cols-2">
              {STARTERS.map((s) => (
                <button key={s} onClick={() => send(s)} className="rounded-xl border border-border p-3 text-left text-sm hover:bg-panel">{s}</button>
              ))}
            </div>
          </motion.div>
        ) : (
          <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6">
            {msgs.map((m, i) => (
              <div key={m.id} id={`turn-${m.id}`}>
                <Bubble m={m} last={i === msgs.length - 1} defaultLogo={threadLogo} projectId={project?.id ?? null} />
              </div>
            ))}
            <div ref={endRef} />
          </div>
        )}
      </div>

      <div className="mx-auto w-full max-w-3xl px-4 pb-3">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            void attachImages(Array.from(e.dataTransfer.files))
          }}
          className="rounded-2xl border border-border bg-panel focus-within:border-muted/60"
        >
          {recording ? (
            <VoiceBar
              lang={prefs.voiceLang}
              autoSubmit={prefs.handsFree}
              onError={(m) => { toast(m, 'error'); if (prefs.handsFree) setPrefs({ handsFree: false }) }}
              onCancel={() => { setRecording(false); if (prefs.handsFree) setPrefs({ handsFree: false }) }}
              onResult={(t, doSubmit) => {
                setRecording(false)
                if (doSubmit) { awaitingReply.current = prefs.handsFree; submit(t) } else setText((x) => (x ? x + ' ' : '') + t)
              }}
            />
          ) : (
            <div className="px-3 pb-2 pt-2.5">
              {queuedMessages.length > 0 && (
                <div className="mb-2 rounded-xl border border-border bg-bg p-2 text-xs">
                  <div className="mb-1 flex items-center justify-between text-muted">
                    <span className="font-medium text-fg">Queued Messages ({queuedMessages.length})</span>
                    <span>Sends after current reply</span>
                  </div>
                  <div className="space-y-1">
                    {queuedMessages.map((q) => (
                      <div key={q.id} className="flex items-center justify-between gap-2 rounded-lg bg-panel px-2 py-1">
                        <span className="truncate text-fg">{q.text || 'Image message'}</span>
                        <button type="button" onClick={() => removeQueuedMessage(q.id)} className="text-muted hover:text-red-400" aria-label="Remove queued message">
                          <X size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {images.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-2">
                  {images.map((src, idx) => (
                    <div key={idx} className="relative">
                      <img src={src} alt="Pasted preview" className="h-14 w-14 rounded-lg border border-border object-cover" />
                      <button
                        type="button"
                        aria-label="Remove image"
                        onClick={() => setImages((prev) => prev.filter((_, j) => j !== idx))}
                        className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-side text-fg hover:bg-panel"
                      >
                        <X size={11} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <textarea
                ref={textareaRef}
                aria-label="Message"
                rows={1}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onPaste={onPaste}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() } }}
                placeholder="Ask anything, or paste/drop images…"
                className="max-h-[108px] min-h-[36px] w-full resize-none overflow-y-auto bg-transparent px-0.5 py-1 text-sm leading-6 outline-none"
              />
              <input
                ref={imgInput}
                type="file"
                hidden
                multiple
                accept="image/*"
                onChange={(e) => { if (e.target.files) void attachImages(Array.from(e.target.files)); e.target.value = '' }}
              />
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Attach image"
                    title="Attach or paste (Ctrl+V) image"
                    disabled={streaming}
                    onClick={() => imgInput.current?.click()}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted hover:bg-bubble hover:text-fg disabled:opacity-40"
                  >
                    <Plus size={15} />
                  </button>

                  {/* Model Switcher inside composer */}
                  <div className="relative" ref={modelMenuRef}>
                    <button
                      type="button"
                      onClick={() => setModelMenu((o) => !o)}
                      title="Switch active AI model"
                      className="inline-flex h-7 max-w-[200px] items-center gap-1.5 rounded-md px-2 text-xs text-muted hover:bg-bubble hover:text-fg"
                    >
                      {activeRoute ? (
                        <>
                          <ProviderLogo id={activeRoute.provider} size={12} />
                          <span className="truncate">{formatModelName(activeRoute.model).label}</span>
                        </>
                      ) : (
                        <span>Select model</span>
                      )}
                      <ChevronDown size={11} className="shrink-0" />
                    </button>

                    {modelMenu && (
                      <div className="absolute bottom-full left-0 z-40 mb-2 w-72 rounded-xl border border-border bg-bg p-2 text-xs shadow-xl">
                        <input
                          autoFocus
                          value={modelSearch}
                          onChange={(e) => setModelSearch(e.target.value)}
                          placeholder="Search models…"
                          className="mb-2 w-full rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs outline-none focus:border-muted"
                        />
                        <div className="max-h-64 overflow-y-auto space-y-2">
                          {PROVIDERS.filter((p) => ['gemini', 'claude', 'openai'].includes(p.id) && p.capabilities.includes('chat') && summaries[p.id]?.connected && (!freeOnly || p.id !== 'openai')).map((p) => {
                            const sum = summaries[p.id]!
                            const all = sum.models?.length ? sum.models : [sum.model]
                            const q = modelSearch.trim().toLowerCase()
                            const filtered = q ? all.filter((m) => m.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)) : all.slice(0, 8)
                            if (!filtered.length) return null
                            const used = p.limitUnit === 'tokens' ? (sum.usage?.tokens ?? 0) : (sum.usage?.todayRequests ?? 0)
                            const limit = p.dailyLimit
                            const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0
                            const r = 6
                            const c = 2 * Math.PI * r
                            return (
                              <div key={p.id}>
                                <div className="flex items-center justify-between px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
                                  <span className="inline-flex items-center gap-1.5">
                                    <ProviderLogo id={p.id} size={11} /> {p.name}
                                  </span>
                                  <span className="inline-flex items-center gap-1.5 font-normal normal-case tabular-nums">
                                    <svg width="16" height="16" viewBox="0 0 16 16" className="-rotate-90" aria-hidden>
                                      <circle cx="8" cy="8" r={r} fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2" />
                                      <circle
                                        cx="8"
                                        cy="8"
                                        r={r}
                                        fill="none"
                                        stroke={pct > 85 ? '#f59e0b' : '#34d399'}
                                        strokeWidth="2"
                                        strokeDasharray={c}
                                        strokeDashoffset={c - (c * (limit ? Math.max(4, pct) : 15)) / 100}
                                        strokeLinecap="round"
                                      />
                                    </svg>
                                    {limit ? `${used}/${limit} (${pct}%)` : `${sum.usage?.requests ?? 0} req`}
                                  </span>
                                </div>
                                {filtered.map((m) => {
                                  const isSel = activeRoute?.provider === p.id && activeRoute?.model === m
                                  const { label, badge } = formatModelName(m)
                                  return (
                                    <button
                                      key={m}
                                      type="button"
                                      onClick={() => {
                                        setPreferredChat(p.id, m)
                                        void connect(p.id, { model: m })
                                        setModelMenu(false)
                                        setModelSearch('')
                                      }}
                                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left ${isSel ? 'bg-bubble font-medium text-fg' : 'text-muted hover:bg-bubble/60 hover:text-fg'}`}
                                    >
                                      <span className="truncate">{label}</span>
                                      <span className="flex shrink-0 items-center gap-1.5">
                                        {badge && <span className="rounded px-1.5 py-0.5 text-[10px] bg-bubble text-muted">{badge}</span>}
                                        {isSel && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
                                      </span>
                                    </button>
                                  )
                                })}
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={!micOk}
                    onClick={toggleHandsFree}
                    title={prefs.handsFree ? 'Hands-free on' : 'Hands-free off'}
                    className={`flex h-7 w-7 items-center justify-center rounded-md transition ${prefs.handsFree ? 'bg-bubble text-fg' : 'text-muted hover:bg-bubble hover:text-fg'} disabled:opacity-40`}
                  >
                    <Headphones size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label="Voice input"
                    disabled={!micOk || streaming}
                    title={micOk ? 'Speak your message' : 'Speech recognition unavailable'}
                    onClick={startMic}
                    className="flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-bubble hover:text-fg disabled:opacity-40"
                  >
                    <Mic size={15} />
                  </button>
                  {streaming ? (
                    <div className="flex items-center gap-1">
                      {(text.trim() || images.length > 0) && (
                        <button aria-label="Queue message" title="Add to queue" onClick={() => submit()} className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-accent-fg"><ArrowUp size={14} /></button>
                      )}
                      <button aria-label="Stop" onClick={stop} className="flex h-7 w-7 items-center justify-center rounded-full bg-fg text-bg"><Square size={12} /></button>
                    </div>
                  ) : (
                    <button aria-label="Send" onClick={() => submit()} disabled={!text.trim() && images.length === 0} className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-accent-fg disabled:opacity-35"><ArrowUp size={14} /></button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
