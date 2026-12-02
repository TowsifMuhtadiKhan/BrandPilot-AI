import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { motion } from 'framer-motion'
import { ArrowUp, ChevronDown, Copy, FolderCog, Headphones, ImagePlus, Mic, PanelLeftOpen, Pencil, RefreshCw, Square, Volume2, VolumeX, X } from 'lucide-react'
import { VoiceBar, speak, stopSpeaking, speechSupported, ttsSupported } from '@/lib/voice'
import { TaskPill } from './TaskPanel'
import { parseSegments } from '@/ai/cards'
import { useApp, type Message } from '@/store/useApp'
import { PROVIDERS, useProviders } from '@/ai/providers'
import { routeProvider } from '@/ai/router'
import { ProviderLogo } from './ProviderLogo'
import { ProjectCreationCard, ProviderConfigCard, Suggestions, TaskPlanCard, TaskRefCard } from './Cards'
import { PosterStudioCard } from './PosterCard'

const STARTERS = [
  'Give me five online business ideas for Bangladesh.',
  'Help me create a project for my software company.',
  'Create a branded promotional poster for my business.',
  'Suggest a social media content strategy for one week.',
]

function Bubble({ m, last, defaultLogo, projectId }: { m: Message; last: boolean; defaultLogo?: string | null; projectId?: string | null }) {
  const { editMessage, regenerate, streamingThreadId, prefs, toast } = useApp()
  const [speaking, setSpeaking] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(m.content)
  const streaming = streamingThreadId === m.threadId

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
          ) : (
            <Suggestions key={i} items={seg.card.items} />
          ),
        )}
        {streaming && last && !m.content && <span className="text-muted">Thinking…</span>}
      </div>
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
          {ttsSupported && <button aria-label={speaking ? 'Stop reading' : 'Read aloud'} onClick={() => { if (speaking) { stopSpeaking(); setSpeaking(false) } else { const err = speak(m.content, prefs.voiceLang, () => setSpeaking(false)); if (err) toast(err, 'warn'); else setSpeaking(true) } }}>{speaking ? <VolumeX size={14} /> : <Volume2 size={14} />}</button>}
        </div>
      )}
    </div>
  )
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
  const { activeThreadId, threads, projects, messages, assets, composerImages, setComposerImages, send, stop, streamingThreadId, sidebarOpen, toggleSidebar, setPanel, setSettingsTab, prefs, setPrefs, toast } = useApp()
  const { summaries, freeOnly, setPreferredChat, connect } = useProviders()
  const [text, setText] = useState('')
  const [recording, setRecording] = useState(false)
  const [modelMenu, setModelMenu] = useState(false)
  const [modelSearch, setModelSearch] = useState('')
  const [usageOpen, setUsageOpen] = useState(false)
  const activeRoute = routeProvider('chat')
  const endRef = useRef<HTMLDivElement>(null)
  const imgInput = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const awaitingReply = useRef(false)
  const thread = threads.find((t) => t.id === activeThreadId)
  const project = projects.find((p) => p.id === thread?.projectId)
  const msgs = messages.filter((m) => m.threadId === activeThreadId).sort((a, b) => a.createdAt - b.createdAt)
  const streaming = !!streamingThreadId
  const images = composerImages
  const setImages = (fn: string[] | ((prev: string[]) => string[])) =>
    setComposerImages(typeof fn === 'function' ? fn(useApp.getState().composerImages) : fn)

  // Latest image pasted/attached in this thread, or saved logo for this project
  const threadLogo =
    [...msgs].reverse().find((m) => m.role === 'user' && m.images?.length)?.images?.[0] ??
    assets.find((a) => a.kind === 'logo' && a.projectId === (project?.id ?? null))?.dataUrl ??
    assets.find((a) => a.kind === 'logo')?.dataUrl ??
    null

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [msgs.length, msgs.at(-1)?.content.length])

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
    if ((!v && images.length === 0) || streaming) return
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

  return (
    <main className="flex h-full min-w-0 flex-1 flex-col">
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

      <div className="flex-1 overflow-y-auto">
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
            {msgs.map((m, i) => <Bubble key={m.id} m={m} last={i === msgs.length - 1} defaultLogo={threadLogo} projectId={project?.id ?? null} />)}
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
          className="rounded-[26px] border border-border bg-bubble shadow-lg shadow-black/10 focus-within:border-muted/60"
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
            <div className="p-2">
              {images.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-2 px-2 pt-1">
                  {images.map((src, idx) => (
                    <div key={idx} className="relative">
                      <img src={src} alt="Pasted preview" className="h-16 w-16 rounded-xl border border-border object-cover" />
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
              <div className="flex items-center gap-1.5 px-1.5 py-0.5">
                <button
                  type="button"
                  aria-label="Attach image"
                  title="Attach or paste (Ctrl+V) image"
                  disabled={streaming}
                  onClick={() => imgInput.current?.click()}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-panel hover:text-fg disabled:opacity-40"
                >
                  <ImagePlus size={18} />
                </button>
                <input
                  ref={imgInput}
                  type="file"
                  hidden
                  multiple
                  accept="image/*"
                  onChange={(e) => { if (e.target.files) void attachImages(Array.from(e.target.files)); e.target.value = '' }}
                />
                <textarea
                  ref={textareaRef}
                  aria-label="Message"
                  rows={1}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onPaste={onPaste}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() } }}
                  placeholder="Message BrandPilot AI… (paste or drop images)"
                  className="max-h-[108px] min-h-[36px] flex-1 resize-none overflow-y-auto bg-transparent px-1 py-1.5 text-sm leading-6 outline-none"
                />
                <button aria-label="Voice input" disabled={!micOk || streaming} title={micOk ? 'Speak your message' : 'Speech recognition is not supported in this browser (try Chrome or Edge)'} onClick={startMic} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-panel hover:text-fg disabled:opacity-40"><Mic size={18} /></button>
                {streaming ? (
                  <button aria-label="Stop" onClick={stop} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-fg text-bg"><Square size={15} /></button>
                ) : (
                  <button aria-label="Send" onClick={() => submit()} disabled={!text.trim() && images.length === 0} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg disabled:opacity-40"><ArrowUp size={16} /></button>
                )}
              </div>
            </div>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2.5 px-2 text-xs text-muted">
          <span className="inline-flex h-6 items-center overflow-hidden rounded-md border border-border" role="group" aria-label="Voice language">
            {([['en-US', 'EN'], ['bn-BD', 'বাং']] as const).map(([l, label]) => (
              <button key={l} disabled={recording} onClick={() => setPrefs({ voiceLang: l })} className={`h-full px-2.5 text-[11px] leading-none ${prefs.voiceLang === l ? 'bg-bubble font-medium text-fg' : 'hover:text-fg'}`}>{label}</button>
            ))}
          </span>
          <button disabled={!micOk} onClick={toggleHandsFree} className={`inline-flex h-6 items-center gap-1.5 rounded-md border px-2 text-[11px] transition ${prefs.handsFree ? 'border-accent bg-bubble text-fg' : 'border-transparent hover:text-fg'} disabled:opacity-40`}>
            <Headphones size={12} /> Hands-free {prefs.handsFree ? 'on' : 'off'}
          </button>
          <button
            type="button"
            disabled={!ttsSupported}
            onClick={() => { const next = !prefs.autoRead; setPrefs({ autoRead: next }); if (!next) stopSpeaking() }}
            className={`inline-flex h-6 items-center gap-1.5 rounded-md border px-2 text-[11px] transition ${prefs.autoRead ? 'border-accent bg-bubble text-fg' : 'border-transparent hover:text-fg'} disabled:opacity-40`}
          >
            <Volume2 size={12} /> Read replies {prefs.autoRead ? 'on' : 'off'}
          </button>

          {/* Model Switcher on the toolbar line below the composer */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setModelMenu((o) => !o)}
              title="Switch active AI model"
              className="inline-flex h-6 max-w-[180px] items-center gap-1.5 rounded-md border border-border bg-panel px-2 text-[11px] text-fg hover:bg-bubble"
            >
              {activeRoute ? (
                <>
                  <ProviderLogo id={activeRoute.provider} size={11} />
                  <span className="truncate">{activeRoute.model}</span>
                </>
              ) : (
                <span className="text-muted">Select model</span>
              )}
              <ChevronDown size={11} className="shrink-0 text-muted" />
            </button>

            {modelMenu && (
              <div className="absolute bottom-full left-0 z-40 mb-2 w-72 rounded-xl border border-border bg-panel p-2 text-xs shadow-2xl">
                <input
                  autoFocus
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder="Search models (Claude, DeepSeek, Gemini…)"
                  className="mb-2 w-full rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs outline-none focus:border-muted"
                />
                <div className="max-h-64 overflow-y-auto space-y-2">
                  {PROVIDERS.filter((p) => p.capabilities.includes('chat') && summaries[p.id]?.connected && (!freeOnly || p.id !== 'openai')).map((p) => {
                    const sum = summaries[p.id]!
                    const all = sum.models?.length ? sum.models : [sum.model]
                    const q = modelSearch.trim().toLowerCase()
                    const filtered = q ? all.filter((m) => m.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)) : all.slice(0, 8)
                    if (!filtered.length) return null
                    return (
                      <div key={p.id}>
                        <div className="flex items-center gap-1.5 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
                          <ProviderLogo id={p.id} size={11} /> {p.name}
                        </div>
                        {filtered.map((m) => {
                          const isSel = activeRoute?.provider === p.id && activeRoute?.model === m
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
                              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left ${isSel ? 'bg-bubble font-medium text-fg' : 'text-muted hover:bg-bubble/60 hover:text-fg'}`}
                            >
                              <span className="truncate">{m}</span>
                              {isSel && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />}
                            </button>
                          )
                        })}
                      </div>
                    )
                  })}
                  {!summaries.experiential?.connected && (
                    <button
                      type="button"
                      onClick={() => { setModelMenu(false); setSettingsTab('providers'); setPanel('settings') }}
                      className="w-full rounded-lg border border-dashed border-border px-2.5 py-2 text-left text-[11px] text-muted hover:bg-bubble hover:text-fg"
                    >
                      + Connect Experiential Labs (Claude, DeepSeek, GPT-6 Luna) →
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Provider Usage & Quota Progress Bars (Antigravity-style) */}
          {Object.keys(summaries).length > 0 && (
            <div className="relative ml-auto">
              {(() => {
                const activeMeta = PROVIDERS.find((p) => p.id === activeRoute?.provider)
                const activeSum = activeRoute ? summaries[activeRoute.provider] : undefined
                const used = activeMeta?.limitUnit === 'tokens' ? (activeSum?.usage?.tokens ?? 0) : (activeSum?.usage?.todayRequests ?? 0)
                const limit = activeMeta?.dailyLimit ?? null
                const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0
                return (
                  <button
                    type="button"
                    onClick={() => setUsageOpen((o) => !o)}
                    className="inline-flex h-6 items-center gap-2 rounded-md border border-border bg-panel px-2 text-[11px] text-fg hover:bg-bubble"
                    title="View provider usage & remaining free limits"
                  >
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    <span className="tabular-nums">
                      {limit ? `${used.toLocaleString()} / ${limit.toLocaleString()}` : `${activeSum?.usage?.requests ?? 0} req`}
                    </span>
                    {limit && (
                      <span className="h-1.5 w-12 overflow-hidden rounded-full bg-border">
                        <span className={`block h-full rounded-full ${pct > 85 ? 'bg-amber-400' : 'bg-emerald-500'}`} style={{ width: `${Math.max(used > 0 ? 6 : 2, pct)}%` }} />
                      </span>
                    )}
                  </button>
                )
              })()}

              {usageOpen && (
                <div className="absolute bottom-full right-0 z-40 mb-2 w-72 rounded-xl border border-border bg-panel p-3 text-xs shadow-2xl">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-semibold text-fg">Free-Tier Usage &amp; Limits</span>
                    <button type="button" onClick={() => { setUsageOpen(false); setSettingsTab('providers'); setPanel('settings') }} className="text-[11px] text-muted underline hover:text-fg">Settings</button>
                  </div>
                  <div className="space-y-2.5">
                    {PROVIDERS.filter((p) => summaries[p.id]?.connected).map((p) => {
                      const s = summaries[p.id]!
                      const used = p.limitUnit === 'tokens' ? (s.usage?.tokens ?? 0) : (s.usage?.todayRequests ?? 0)
                      const limit = p.dailyLimit
                      const left = limit ? Math.max(0, limit - used) : null
                      const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0
                      return (
                        <div key={p.id} className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1.5 font-medium text-fg">
                              <span className="h-2 w-2 rounded-full bg-emerald-400" />
                              <ProviderLogo id={p.id} size={12} /> {p.name}
                            </span>
                            <span className="tabular-nums text-[10px] text-muted">
                              {limit ? `${left?.toLocaleString()} left` : `${s.usage?.requests ?? 0} req`}
                            </span>
                          </div>
                          {limit !== null && (
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
                              <div className={`h-full rounded-full ${pct > 85 ? 'bg-amber-400' : 'bg-emerald-500'}`} style={{ width: `${Math.max(used > 0 ? 4 : 0, pct)}%` }} />
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
          {!micOk && <span>Voice input needs Chrome, Edge or Safari.</span>}
        </div>
      </div>
    </main>
  )
}
