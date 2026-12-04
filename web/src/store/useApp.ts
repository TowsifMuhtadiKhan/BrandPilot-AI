import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { nanoid } from 'nanoid'
import { type ProviderConfig, isConfigured, streamChat, systemPrompt, titleFrom, type ChatMsg } from '@/ai/provider'
import type { Task } from '@/tasks/types'
import { contextFrom, defaultFiles, subtreeIds, withFiles, type ProjectFile } from '@/lib/projectFiles'
import { generateImage, routeProvider } from '@/ai/router'
import { useAuth } from './useAuth'

export interface Project {
  id: string
  name: string
  description: string
  category: string
  objectives: string
  /** Legacy field, migrated into the Instructions file. */
  instructions: string
  files: ProjectFile[]
  language: string
  createdAt: number
}
export interface Thread {
  id: string
  projectId: string | null
  title: string
  pinned: boolean
  archived: boolean
  titleAuto: boolean
  createdAt: number
  updatedAt: number
}
export interface Message {
  id: string
  threadId: string
  role: 'user' | 'assistant'
  content: string
  images?: string[]
  createdAt: number
  error?: string
  /** Locally generated card shown when a requirement is missing (e.g. no AI provider). */
  needs?: 'provider'
  /** Chat-thread interaction requested by a running task (config, approval, clarification, recovery). */
  taskRef?: { taskId: string; stepId: string; kind: 'provider' | 'approval' | 'clarify' | 'recover' }
  /** Resolution state of AI cards keyed by card index. */
  resolved?: Record<number, string>
}

type Theme = 'light' | 'dark'
export interface Prefs { voiceLang: 'en-US' | 'bn-BD'; autoRead: boolean; handsFree: boolean }

export interface Asset {
  id: string
  projectId: string | null
  kind: 'logo' | 'poster' | 'image' | 'reference'
  name: string
  dataUrl: string
  prompt?: string
  model?: string
  createdAt: number
}

export interface AutomationRun {
  id: string
  at: number
  status: 'completed' | 'failed' | 'pending_approval' | 'approved' | 'rejected' | 'published'
  output?: string
  imageDataUrl?: string
  error?: string
  postId?: string
}

export interface Automation {
  id: string
  projectId: string | null
  /** Corresponding chat thread inside the project for this automation. */
  threadId?: string
  name: string
  prompt: string
  frequency: 'daily' | 'weekly' | 'manual'
  time: string
  /** Optional multiple daily run times (e.g. ['08:00', '18:00', '21:30']). */
  times?: string[]
  includeImage?: boolean
  destination?: 'draft' | 'facebook'
  requireApproval: boolean
  active: boolean
  lastRunAt?: number
  runs: AutomationRun[]
}

export interface PosterDraft {
  id: string
  title: string
  layout?: 'bold_bottom' | 'minimal_center' | 'top_banner' | 'clean_frame'
  platform?: 'square' | 'facebook' | 'story' | 'instagram_portrait' | 'linkedin'
  prompt: string
  headline: string
  subtext: string
  cta: string
  color: string
  bgUrl: string | null
  logoUrl: string | null
  usedModel: string
  projectId: string | null
  busy: boolean
  err: string | null
  needCf: boolean
  jobId?: string | null
  stage?: number
  stageLabel?: string
  progress?: number
  seed?: number | null
  qualityScore?: number | null
  qualityNotes?: string | null
  versionId?: string | null
}

interface State {
  projects: Project[]
  threads: Thread[]
  messages: Message[]
  assets: Asset[]
  automations: Automation[]
  activeThreadId: string | null
  /** File currently open in the main workspace (not persisted). */
  activeFile: { projectId: string; fileId: string } | null
  view: 'chat' | 'assets' | 'automations'
  selectedAutomationId: string | null
  composerImages: string[]
  /** Poster currently open in the contextual right-side editor (not persisted). */
  editingPosterId: string | null
  posterDrafts: Record<string, PosterDraft>
  setEditingPoster: (id: string | null) => void
  upsertPosterDraft: (id: string, patch: Partial<PosterDraft>) => void
  provider: ProviderConfig
  theme: Theme
  sidebarOpen: boolean
  panel: null | 'project' | 'settings'
  settingsTab: 'general' | 'providers' | 'social'
  setSettingsTab: (t: 'general' | 'providers' | 'social') => void
  streamingThreadId: string | null
  queuedMessages: { id: string; threadId: string; text: string; images?: string[]; createdAt: number }[]
  removeQueuedMessage: (id: string) => void
  tasks: Task[]
  prefs: Prefs
  taskPanel: { open: boolean; width: number }
  toasts: { id: string; text: string; threadId?: string; tone: 'info' | 'ok' | 'warn' | 'error' }[]
  setView: (v: State['view']) => void
  openAutomation: (id: string | null) => void
  attachComposerImage: (dataUrl: string) => void
  setComposerImages: (imgs: string[]) => void
  addAsset: (a: Omit<Asset, 'id' | 'createdAt'>) => string
  deleteAsset: (id: string) => void
  addAutomation: (a: Omit<Automation, 'id' | 'runs'>) => string
  updateAutomation: (id: string, patch: Partial<Automation>) => void
  deleteAutomation: (id: string) => void
  runAutomation: (id: string) => Promise<void>
  decideAutomationRun: (automationId: string, runId: string, approved: boolean) => void
  publishRunToFacebook: (automationId: string, runId: string) => Promise<void>
  setPrefs: (p: Partial<Prefs>) => void
  setTaskPanel: (p: Partial<{ open: boolean; width: number }>) => void
  toast: (text: string, tone?: 'info' | 'ok' | 'warn' | 'error', threadId?: string) => void
  dismissToast: (id: string) => void
  resetData: () => void
  postAssistant: (threadId: string, m: Partial<Message>) => string

  newChat: (projectId?: string | null) => string
  setActive: (id: string | null) => void
  createProject: (p: Partial<Project> & { name: string }) => string
  addFile: (projectId: string, name: string, content?: string, parentId?: string | null, folder?: boolean) => string
  openFile: (projectId: string, fileId: string) => void
  updateFile: (projectId: string, fileId: string, patch: Partial<Pick<ProjectFile, "name" | "content" | "inContext">>) => void
  deleteFile: (projectId: string, fileId: string) => void
  updateProject: (id: string, patch: Partial<Project>) => void
  deleteProject: (id: string) => void
  updateThread: (id: string, patch: Partial<Thread>) => void
  deleteThread: (id: string) => void
  setProvider: (p: ProviderConfig) => void
  setTheme: (t: Theme) => void
  toggleSidebar: () => void
  setPanel: (p: State['panel']) => void
  resolveCard: (messageId: string, index: number, value: string) => void
  editMessage: (messageId: string, content: string) => void
  send: (text: string, images?: string[]) => Promise<void>
  regenerate: (threadId: string) => Promise<void>
  stop: () => void
}

let controller: AbortController | null = null

async function syncAutomations(s: Pick<State, 'automations' | 'projects'>) {
  const uid = useAuth.getState().user?.id
  if (!uid) return
  const payload = s.automations.map((a) => {
    const p = s.projects.find((x) => x.id === a.projectId)
    const ctx = p ? systemPrompt({ projectName: p.name, description: p.description, instructions: contextFrom(p), language: p.language }) : ''
    return { ...a, contextText: ctx }
  })
  await fetch('/api/automations/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-User-Id': uid },
    body: JSON.stringify({ automations: payload }),
  }).catch(() => {})
}

export const useApp = create<State>()(
  persist(
    (set, get) => ({
      projects: [],
      threads: [],
      messages: [],
      assets: [],
      automations: [],
      activeThreadId: null,
      activeFile: null,
      view: 'chat',
      selectedAutomationId: null,
      composerImages: [],
      editingPosterId: null,
      posterDrafts: {},
      queuedMessages: [],
      removeQueuedMessage: (id) => set((s) => ({ queuedMessages: s.queuedMessages.filter((q) => q.id !== id) })),
      setEditingPoster: (editingPosterId) => set({ editingPosterId }),
      upsertPosterDraft: (id, patch) =>
        set((s) => ({
          posterDrafts: {
            ...s.posterDrafts,
            [id]: { ...(s.posterDrafts[id] ?? { id, title: 'Poster', prompt: '', headline: '', subtext: '', cta: '', color: '#84cc16', bgUrl: null, logoUrl: null, usedModel: '', projectId: null, busy: false, err: null, needCf: false }), ...patch },
          },
        })),
      provider: { baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o-mini' },
      theme: 'dark',
      sidebarOpen: true,
      panel: null,
      settingsTab: 'general',
      setSettingsTab: (settingsTab) => set({ settingsTab }),
      streamingThreadId: null,
      tasks: [],
      prefs: { voiceLang: 'en-US', autoRead: false, handsFree: false },
      taskPanel: { open: true, width: 340 },
      toasts: [],
      setView: (view) => set({ view, activeFile: null }),
      openAutomation: (id) => set({ view: 'automations', selectedAutomationId: id, activeFile: null }),
      attachComposerImage: (dataUrl) => set((s) => ({ composerImages: [...s.composerImages, dataUrl].slice(0, 4) })),
      setComposerImages: (composerImages) => set({ composerImages }),
      addAsset: (a) => {
        const id = nanoid(10)
        set((s) => ({ assets: [{ ...a, id, createdAt: Date.now() }, ...s.assets] }))
        return id
      },
      deleteAsset: (id) => set((s) => ({ assets: s.assets.filter((a) => a.id !== id) })),
      addAutomation: (a) => {
        const id = nanoid(10)
        const threadId = a.threadId ?? nanoid(10)
        const now = Date.now()
        set((s) => ({
          threads: [
            { id: threadId, projectId: a.projectId, title: `Automation: ${a.name}`, pinned: false, archived: false, titleAuto: false, createdAt: now, updatedAt: now },
            ...s.threads,
          ],
          messages: [
            ...s.messages,
            {
              id: nanoid(10),
              threadId,
              role: 'assistant',
              content: `Workflow **${a.name}** created (${a.frequency === 'manual' ? 'manual' : `${a.frequency} at ${a.time}`}). Runs and generated content for this automation will appear here.`,
              createdAt: now,
            },
          ],
          automations: [{ ...a, id, threadId, runs: [] }, ...s.automations],
        }))
        void syncAutomations(get())
        return id
      },
      updateAutomation: (id, patch) => {
        set((s) => ({ automations: s.automations.map((a) => (a.id === id ? { ...a, ...patch } : a)) }))
        void syncAutomations(get())
      },
      deleteAutomation: (id) => {
        set((s) => ({ automations: s.automations.filter((a) => a.id !== id) }))
        void syncAutomations(get())
      },
      runAutomation: async (id) => {
        const auto = get().automations.find((a) => a.id === id)
        if (!auto) return
        if (!isConfigured(get().provider)) {
          get().toast('Connect an AI provider in Settings before running automations.', 'warn')
          set({ panel: 'settings' })
          return
        }
        const project = get().projects.find((p) => p.id === auto.projectId)
        const ctl = new AbortController()
        const runId = nanoid(8)
        const taskId = nanoid(10)
        const s1 = nanoid(6)
        const s2 = nanoid(6)
        const s3 = nanoid(6)
        const startedAt = Date.now()
        set((s) => ({
          tasks: [
            {
              id: taskId,
              threadId: s.activeThreadId ?? '',
              projectId: auto.projectId,
              name: `Automation: ${auto.name}`,
              status: 'in_progress',
              activeMs: 0,
              createdAt: startedAt,
              startedAt,
              runStartedAt: startedAt,
              steps: [
                { id: s1, title: 'Load project instructions & brand context', prompt: '', status: 'completed', startedAt, endedAt: startedAt },
                { id: s2, title: 'Generate content with AI', prompt: auto.prompt, status: 'in_progress', startedAt },
                { id: s3, title: auto.requireApproval ? 'Queue for user approval' : 'Finalize output', prompt: '', status: 'queued' },
              ],
              events: [
                { at: startedAt, text: `Started automation "${auto.name}"` },
                { at: startedAt, text: project ? `Loaded context from project "${project.name}"` : 'Running without project context' },
              ],
            },
            ...s.tasks,
          ],
          taskPanel: { ...s.taskPanel, open: true },
        }))
        let out = ''
        try {
          for await (const c of streamChat(
            get().provider,
            [
              {
                role: 'system',
                content: systemPrompt({
                  projectName: project?.name,
                  description: project?.description,
                  instructions: contextFrom(project),
                  language: project?.language,
                }),
              },
              { role: 'user', content: auto.prompt },
            ],
            ctl.signal,
          ))
            out += c
          let imageDataUrl: string | undefined
          if (auto.includeImage && routeProvider('image')) {
            try {
              const img = await generateImage(`${auto.prompt}. Clean promotional brand visual, high quality, no text.`)
              imageDataUrl = img.dataUrl
            } catch { /* keep text output even if image fails */ }
          }
          const status: AutomationRun['status'] = auto.requireApproval ? 'pending_approval' : 'completed'
          const doneAt = Date.now()
          set((s) => ({
            automations: s.automations.map((a) =>
              a.id === id
                ? { ...a, lastRunAt: doneAt, runs: [{ id: runId, at: doneAt, status, output: out.trim(), ...(imageDataUrl ? { imageDataUrl } : {}) }, ...a.runs].slice(0, 20) }
                : a,
            ),
            tasks: s.tasks.map((t) =>
              t.id === taskId
                ? {
                    ...t,
                    status: auto.requireApproval ? 'waiting_approval' : 'completed',
                    endedAt: auto.requireApproval ? undefined : doneAt,
                    activeMs: doneAt - startedAt,
                    runStartedAt: undefined,
                    result: out.trim(),
                    steps: t.steps.map((st) =>
                      st.id === s2
                        ? { ...st, status: 'completed', endedAt: doneAt, output: out.trim() }
                        : st.id === s3
                          ? { ...st, status: auto.requireApproval ? 'waiting_approval' : 'completed', endedAt: auto.requireApproval ? undefined : doneAt }
                          : st,
                    ),
                    events: [...t.events, { at: doneAt, text: auto.requireApproval ? 'Content ready — waiting for your approval' : 'Completed automation run' }],
                  }
                : t,
            ),
          }))
          if (auto.threadId) {
            get().postAssistant(auto.threadId, {
              content: `**${auto.name}** run completed${auto.requireApproval ? ' (awaiting approval in Automations)' : ''}:\n\n${out.trim()}`,
            })
          }
          get().toast(
            auto.requireApproval ? `"${auto.name}" generated content — awaiting approval.` : `"${auto.name}" completed.`,
            auto.requireApproval ? 'info' : 'ok',
          )
        } catch (e) {
          const errAt = Date.now()
          const msg = (e as Error).message
          set((s) => ({
            automations: s.automations.map((a) =>
              a.id === id
                ? { ...a, lastRunAt: errAt, runs: [{ id: runId, at: errAt, status: 'failed' as const, error: msg }, ...a.runs].slice(0, 20) }
                : a,
            ),
            tasks: s.tasks.map((t) =>
              t.id === taskId
                ? {
                    ...t,
                    status: 'failed',
                    endedAt: errAt,
                    activeMs: errAt - startedAt,
                    runStartedAt: undefined,
                    steps: t.steps.map((st) => (st.id === s2 ? { ...st, status: 'failed', error: msg, endedAt: errAt } : st)),
                    events: [...t.events, { at: errAt, text: `Failed: ${msg}`, level: 'error' }],
                  }
                : t,
            ),
          }))
          get().toast(`"${auto.name}" failed: ${msg}`, 'error')
        }
      },
      decideAutomationRun: (automationId, runId, approved) =>
        set((s) => ({
          automations: s.automations.map((a) =>
            a.id === automationId
              ? { ...a, runs: a.runs.map((r) => (r.id === runId ? { ...r, status: approved ? 'approved' : 'rejected' } : r)) }
              : a,
          ),
        })),
      publishRunToFacebook: async (automationId, runId) => {
        const auto = get().automations.find((a) => a.id === automationId)
        const run = auto?.runs.find((r) => r.id === runId)
        if (!auto || !run?.output) return
        const uid = useAuth.getState().user?.id ?? 'guest'
        const r = await fetch('/api/social/facebook/publish', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-User-Id': uid },
          body: JSON.stringify({ message: run.output, imageDataUrl: run.imageDataUrl }),
        })
        const j = await r.json().catch(() => ({}))
        if (!r.ok) {
          get().toast(j.error ?? `Facebook publish failed (${r.status})`, 'error')
          return
        }
        set((s) => ({
          automations: s.automations.map((a) =>
            a.id === automationId
              ? { ...a, runs: a.runs.map((x) => (x.id === runId ? { ...x, status: 'published', postId: j.postId } : x)) }
              : a,
          ),
        }))
        get().toast(`Published to Facebook Page (ID: ${j.postId})`, 'ok')
      },
      setPrefs: (p) => set((s) => ({ prefs: { ...s.prefs, ...p } })),
      setTaskPanel: (p) => set((s) => ({ taskPanel: { ...s.taskPanel, ...p } })),
      toast: (text, tone = 'info', threadId) => {
        const id = nanoid(6)
        set((s) => ({ toasts: [...s.toasts, { id, text, tone, threadId }] }))
        setTimeout(() => get().dismissToast(id), 8000)
      },
      dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
      resetData: () => set({ provider: { baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o-mini' }, projects: [], threads: [], messages: [], assets: [], automations: [], tasks: [], activeThreadId: null, activeFile: null, view: 'chat', composerImages: [], panel: null, streamingThreadId: null, toasts: [] }),
      postAssistant: (threadId, m) => {
        const id = nanoid(10)
        set((s) => ({ messages: [...s.messages, { id, threadId, role: 'assistant', content: '', createdAt: Date.now(), ...m }] }))
        return id
      },

      newChat: (projectId = null) => {
        const id = nanoid(10)
        const now = Date.now()
        set((s) => ({
          threads: [{ id, projectId, title: 'New chat', pinned: false, archived: false, titleAuto: true, createdAt: now, updatedAt: now }, ...s.threads],
          activeThreadId: id,
          activeFile: null,
          view: 'chat',
        }))
        return id
      },
      setActive: (id) => set({ activeThreadId: id, activeFile: null, view: 'chat' }),
      createProject: (p) => {
        const id = nanoid(10)
        set((s) => ({
          projects: [
            ...s.projects,
            { id, description: '', category: '', objectives: '', instructions: '', language: 'English', createdAt: Date.now(), files: defaultFiles(p), ...p },
          ],
        }))
        return id
      },
      openFile: (projectId, fileId) => set({ activeFile: { projectId, fileId }, activeThreadId: null, view: 'chat' }),
      addFile: (projectId, name, content = '', parentId = null, folder = false) => {
        const id = nanoid(8)
        const f: ProjectFile = { id, name: name.trim() || 'Untitled', kind: 'notes', content, inContext: false, system: false, parentId, folder, updatedAt: Date.now() }
        set((s) => ({ projects: s.projects.map((p) => (p.id === projectId ? { ...p, files: [...p.files, f] } : p)) }))
        return id
      },
      updateFile: (projectId, fileId, patch) =>
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId ? { ...p, files: p.files.map((f) => (f.id === fileId ? { ...f, ...(f.system ? { ...patch, name: f.name } : patch), updatedAt: Date.now() } : f)) } : p,
          ),
        })),
      deleteFile: (projectId, fileId) =>
        set((s) => ({
          projects: s.projects.map((p) => {
            if (p.id !== projectId) return p
            const gone = subtreeIds(p.files, fileId)
            return { ...p, files: p.files.filter((f) => !gone.has(f.id) || f.system) }
          }),
          activeFile: s.activeFile?.fileId === fileId ? null : s.activeFile,
        })),
      updateProject: (id, patch) => set((s) => ({ projects: s.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)) })),
      deleteProject: (id) =>
        set((s) => {
          const gone = new Set(s.threads.filter((t) => t.projectId === id).map((t) => t.id))
          return {
            tasks: s.tasks.filter((t) => !gone.has(t.threadId)),
            projects: s.projects.filter((p) => p.id !== id),
            threads: s.threads.filter((t) => t.projectId !== id),
            messages: s.messages.filter((m) => !gone.has(m.threadId)),
            activeThreadId: s.activeThreadId && gone.has(s.activeThreadId) ? null : s.activeThreadId,
            panel: null,
      settingsTab: 'general',
      setSettingsTab: (settingsTab) => set({ settingsTab }),
          }
        }),
      updateThread: (id, patch) => set((s) => ({ threads: s.threads.map((t) => (t.id === id ? { ...t, ...patch } : t)) })),
      deleteThread: (id) =>
        set((s) => ({
          threads: s.threads.filter((t) => t.id !== id),
          messages: s.messages.filter((m) => m.threadId !== id),
          tasks: s.tasks.filter((t) => t.threadId !== id),
          activeThreadId: s.activeThreadId === id ? null : s.activeThreadId,
        })),
      setProvider: (provider) => set({ provider }),
      setTheme: (theme) => set({ theme }),
      toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
      setPanel: (panel) => set({ panel }),
      resolveCard: (messageId, index, value) =>
        set((s) => ({ messages: s.messages.map((m) => (m.id === messageId ? { ...m, resolved: { ...m.resolved, [index]: value } } : m)) })),
      editMessage: (messageId, content) => {
        const msg = get().messages.find((m) => m.id === messageId)
        if (!msg || msg.role !== 'user') return
        // Truncate everything after the edited message, then regenerate.
        set((s) => {
          const after = s.messages.filter((m) => m.threadId === msg.threadId && m.createdAt > msg.createdAt).map((m) => m.id)
          return { messages: s.messages.filter((m) => !after.includes(m.id)).map((m) => (m.id === messageId ? { ...m, content } : m)) }
        })
        void get().regenerate(msg.threadId)
      },

      send: async (text, images) => {
        let threadId = get().activeThreadId
        if (!threadId) threadId = get().newChat()
        const tid = threadId
        const now = Date.now()
        if (get().streamingThreadId) {
          set((s) => ({
            queuedMessages: [...s.queuedMessages, { id: nanoid(8), threadId: tid, text, ...(images?.length ? { images } : {}), createdAt: now }],
          }))
          return
        }
        set((s) => ({
          messages: [...s.messages, { id: nanoid(10), threadId: tid, role: 'user', content: text, ...(images?.length ? { images } : {}), createdAt: now }],
          threads: s.threads.map((t) =>
            t.id === tid ? { ...t, updatedAt: now, title: t.titleAuto && t.title === 'New chat' ? titleFrom(text || 'Image') : t.title } : t,
          ),
        }))
        await get().regenerate(tid)
      },

      regenerate: async (threadId) => {
        const s0 = get()
        // Drop trailing assistant message(s) so we regenerate the last turn.
        const thread = s0.threads.find((t) => t.id === threadId)
        if (!thread) return
        let msgs = s0.messages.filter((m) => m.threadId === threadId)
        while (msgs.length && msgs[msgs.length - 1].role === 'assistant') {
          const drop = msgs[msgs.length - 1].id
          msgs = msgs.slice(0, -1)
          set((s) => ({ messages: s.messages.filter((m) => m.id !== drop) }))
        }
        if (!msgs.length) return

        const aid = nanoid(10)
        const base: Message = { id: aid, threadId, role: 'assistant', content: '', createdAt: Date.now() + 1 }

        if (!isConfigured(get().provider)) {
          // Intelligent configuration: pause the task, ask for the provider, resume afterwards.
          set((s) => ({ messages: [...s.messages, { ...base, needs: 'provider' }] }))
          return
        }

        set((s) => ({ messages: [...s.messages, base], streamingThreadId: threadId }))
        const project = get().projects.find((p) => p.id === thread.projectId)
        const history: ChatMsg[] = [
          {
            role: 'system',
            content: systemPrompt({
              projectName: project?.name,
              description: project?.description,
              instructions: contextFrom(project),
              language: project?.language,
            }),
          },
          ...msgs.map((m) => ({ role: m.role, content: m.content, ...(m.images?.length ? { images: m.images } : {}) })),
        ]
        controller = new AbortController()
        let pendingChunk = ''
        let flushTimer: ReturnType<typeof setTimeout> | null = null
        const flush = () => {
          flushTimer = null
          if (!pendingChunk) return
          const batch = pendingChunk
          pendingChunk = ''
          set((s) => ({ messages: s.messages.map((m) => (m.id === aid ? { ...m, content: m.content + batch } : m)) }))
        }
        try {
          for await (const chunk of streamChat(get().provider, history, controller.signal)) {
            pendingChunk += chunk
            if (!flushTimer) flushTimer = setTimeout(flush, 80)
          }
          if (flushTimer) clearTimeout(flushTimer)
          flush()
        } catch (e) {
          if (flushTimer) clearTimeout(flushTimer)
          flush()
          if ((e as Error).name !== 'AbortError') {
            set((s) => ({ messages: s.messages.map((m) => (m.id === aid ? { ...m, error: (e as Error).message } : m)) }))
          }
        } finally {
          controller = null
          const lastUserText = msgs[msgs.length - 1]?.content ?? ''
          const wantsImage =
            (/\b(generate|create|make|need|want|give|draw|design|show)\b/i.test(lastUserText) &&
              /\b(image|poster|banner|flyer|graphic|visual|picture)\b/i.test(lastUserText)) ||
            /->/.test(lastUserText)
          const assistantMsg = get().messages.find((m) => m.id === aid)
          if (
            wantsImage &&
            assistantMsg &&
            !assistantMsg.error &&
            !assistantMsg.content.includes('"poster_studio"') &&
            !assistantMsg.content.includes('"question_card"') &&
            !/\n\s*1\.\s+[^\n?]+\?/.test(assistantMsg.content)
          ) {
            const recentContext = msgs
              .slice(-4)
              .map((m) => m.content)
              .join(' ')
              .replace(/\s+/g, ' ')
              .slice(0, 260)
            const banglaQuoted = assistantMsg.content.match(/"([\u0980-\u09FF][^"\n]{2,80})"/)?.[1] ?? ''
            const quoted = banglaQuoted || (assistantMsg.content.match(/"([^"\n]{4,80})"/)?.[1] ?? '')
            const replyExcerpt = assistantMsg.content
              .replace(/```[\s\S]*?```/g, '')
              .replace(/[#*_`]/g, '')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 260)
            const palette = /blue|cyan/i.test(recentContext)
              ? '#38bdf8'
              : /red|coral/i.test(recentContext)
                ? '#f43f5e'
                : /purple|violet/i.test(recentContext)
                  ? '#a855f7'
                  : /gold|yellow|amber/i.test(recentContext)
                    ? '#f59e0b'
                    : '#22c55e'
            const brandLabel = project?.name ? ` for brand "${project.name}"` : ''
            const sceneSubject = replyExcerpt || lastUserText
            const cardPayload = JSON.stringify({
              type: 'poster_studio',
              title: quoted || project?.name || 'Custom Visual',
              layout: 'clean_frame',
              imagePrompt: `${lastUserText}${brandLabel}. Visual concept & context: ${sceneSubject}`,
              headline: quoted || project?.name || '',
              subtext: '',
              cta: '',
              brandColor: palette,
            })
            set((s) => ({
              messages: s.messages.map((m) =>
                m.id === aid ? { ...m, content: `${m.content}\n\n\`\`\`brandpilot-card\n${cardPayload}\n\`\`\`` } : m,
              ),
            }))
          }
          set((s) => ({ streamingThreadId: null, threads: s.threads.map((t) => (t.id === threadId ? { ...t, updatedAt: Date.now() } : t)) }))
          const next = get().queuedMessages[0]
          if (next) {
            set((s) => ({ queuedMessages: s.queuedMessages.slice(1) }))
            void get().send(next.text, next.images)
          }
        }
      },
      stop: () => controller?.abort(),
    }),
    {
      name: 'brandpilot-ai-v1',
      version: 2,
      storage: createJSONStorage(() => ({
        getItem: (name) => localStorage.getItem(name),
        setItem: (name, value) => {
          if (controller) return
          try { localStorage.setItem(name, value) } catch { /* quota */ }
        },
        removeItem: (name) => localStorage.removeItem(name),
      })),
      migrate: (state) => {
        const st = state as { projects?: Project[] }
        return { ...st, projects: (st.projects ?? []).map((p) => withFiles(p)) } as never
      },
      partialize: (s) => ({
        projects: s.projects,
        threads: s.threads,
        messages: s.messages,
        assets: s.assets,
        automations: s.automations,
        posterDrafts: Object.fromEntries(
          Object.entries(s.posterDrafts).map(([k, v]) => [k, { ...v, busy: false }]),
        ),
        activeThreadId: s.activeThreadId,
        provider: s.provider,
        theme: s.theme,
        sidebarOpen: s.sidebarOpen,
        tasks: s.tasks,
        prefs: s.prefs,
        taskPanel: s.taskPanel,
      }),
    },
  ),
)


