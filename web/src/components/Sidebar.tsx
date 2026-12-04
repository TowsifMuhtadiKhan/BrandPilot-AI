import { useState } from 'react'
import {
  Archive, ArchiveRestore, ChevronDown, ChevronRight, Folder, FolderPlus, Home, Library,
  LogOut, MessageSquare, Moon, PanelLeftClose, PanelLeftOpen, Pencil, Pin, Plus,
  Search, Settings, Sparkles, Sun, Trash2, UserRound, Workflow,
} from 'lucide-react'
import { useApp, type Thread } from '@/store/useApp'
import { useAuth } from '@/store/useAuth'
import { isActive } from '@/tasks/types'
import { StatusIcon } from './TaskPanel'
import { FileTree } from './FileTree'
import { askConfirm, askText } from '@/lib/dialog'
import { cn } from '@/lib/utils'

function relTime(ts: number) {
  const s = Math.max(1, Math.floor((Date.now() - ts) / 1000))
  if (s < 60) return 'now'
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h`
  const d = Math.floor(h / 24)
  if (d < 30) return `${d}d`
  return `${Math.floor(d / 30)}mo`
}

function ThreadRow({ t }: { t: Thread }) {
  const { activeThreadId, setActive, updateThread, deleteThread } = useApp()
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(t.title)
  const act = 'opacity-60 hover:opacity-100'
  const tasks = useApp((s) => s.tasks).filter((x) => x.threadId === t.id && isActive(x))
  const lead = tasks.find((x) => ['waiting_input', 'waiting_approval'].includes(x.status)) ?? tasks[0]
  const isSelected = activeThreadId === t.id
  return (
    <div className={cn('group flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs transition hover:bg-bubble/60', isSelected && 'bg-bubble text-fg')}>
      {renaming ? (
        <input
          autoFocus
          className="min-w-0 flex-1 rounded bg-bg px-1 text-xs outline-none"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => { updateThread(t.id, { title: name.trim() || t.title, titleAuto: false }); setRenaming(false) }}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      ) : (
        <button className={cn('min-w-0 flex-1 truncate text-left', isSelected ? 'font-medium text-fg' : 'text-fg/85')} onClick={() => setActive(t.id)}>
          {t.title}
        </button>
      )}
      {lead && <span title={`Task: ${lead.name}`} aria-label="Active task"><StatusIcon s={lead.status} size={12} /></span>}
      <span className="text-[11px] tabular-nums text-muted group-hover:hidden">{relTime(t.updatedAt)}</span>
      <span className="hidden gap-1.5 group-hover:flex">
        <button aria-label="Rename" className={act} onClick={() => setRenaming(true)}><Pencil size={12} /></button>
        <button aria-label={t.pinned ? 'Unpin' : 'Pin'} className={act} onClick={() => updateThread(t.id, { pinned: !t.pinned })}><Pin size={12} /></button>
        <button aria-label={t.archived ? 'Unarchive' : 'Archive'} className={act} onClick={() => updateThread(t.id, { archived: !t.archived })}>{t.archived ? <ArchiveRestore size={12} /> : <Archive size={12} />}</button>
        <button aria-label="Delete" className={act} onClick={async () => { if (await askConfirm(`Delete "${t.title}"?`)) deleteThread(t.id) }}><Trash2 size={12} /></button>
      </span>
    </div>
  )
}

export function Sidebar() {
  const {
    projects, threads, messages, automations, activeThreadId, activeFile, panel,
    newChat, setActive, setPanel, setView, openAutomation, view, toggleSidebar, theme, setTheme, createProject, sidebarOpen,
  } = useApp()
  const [q, setQ] = useState('')
  const [searching, setSearching] = useState(false)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [showArchived, setShowArchived] = useState(false)
  const [width, setWidth] = useState(280)

  const startResize = (e: React.PointerEvent) => {
    e.preventDefault()
    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'col-resize'
    const move = (ev: PointerEvent) => setWidth(Math.min(420, Math.max(200, ev.clientX - 48)))
    const up = () => {
      document.body.style.userSelect = ''
      document.body.style.cursor = ''
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const matches = (t: Thread) => {
    if (!q.trim()) return true
    const s = q.toLowerCase()
    return t.title.toLowerCase().includes(s) || messages.some((m) => m.threadId === t.id && m.content.toLowerCase().includes(s))
  }
  const sort = (a: Thread, b: Thread) => b.updatedAt - a.updatedAt
  const live = threads.filter((t) => !t.archived && matches(t)).sort(sort)
  const pinned = live.filter((t) => !t.projectId && t.pinned)
  const recent = live.filter((t) => !t.projectId && !t.pinned)
  const archived = threads.filter((t) => t.archived && matches(t))

  const addProject = async () => {
    const name = await askText('New project', 'Project name')
    if (!name) return
    const id = createProject({ name })
    setOpen((o) => ({ ...o, [id]: true }))
    const first = useApp.getState().projects.find((x) => x.id === id)?.files.find((f) => f.kind === 'instructions')
    if (first) useApp.getState().openFile(id, first.id)
    else newChat(id)
  }

  const railBtn = 'flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-bubble hover:text-fg disabled:opacity-35 transition'
  const isHome = view === 'chat' && !activeThreadId && !activeFile && panel !== 'settings'
  const isChat = view === 'chat' && (!!activeThreadId || !!activeFile) && panel !== 'settings'

  return (
    <div className="flex h-full shrink-0">
      {/* Persistent leftmost icon rail */}
      <nav aria-label="Workspace navigation" className="flex h-full w-12 shrink-0 flex-col items-center bg-side py-2.5">
        <button aria-label="BrandPilot AI Home" title="BrandPilot AI" onClick={() => setActive(null)} className="mb-3 flex h-8 w-8 items-center justify-center rounded-lg bg-[#84cc16] text-[#000000]">
          <Sparkles size={16} />
        </button>

        <div className="flex flex-col items-center gap-1">
          <button aria-label="Home" title="Home" onClick={() => setActive(null)} className={cn(railBtn, isHome && 'bg-bubble text-fg')}><Home size={18} /></button>
          <button
            aria-label="Chats"
            title="Chats"
            onClick={() => {
              const latest = threads.find((t) => !t.archived)
              if (latest) setActive(latest.id)
              else newChat(null)
            }}
            className={cn(railBtn, isChat && 'bg-bubble text-fg')}
          >
            <MessageSquare size={18} />
          </button>
          <button aria-label="Automations" title="Automations & Workflows" onClick={() => setView('automations')} className={cn(railBtn, view === 'automations' && panel !== 'settings' && 'bg-bubble text-fg')}><Workflow size={18} /></button>
          <button aria-label="Asset library" title="Asset library" onClick={() => setView('assets')} className={cn(railBtn, view === 'assets' && panel !== 'settings' && 'bg-bubble text-fg')}><Library size={18} /></button>
          {!sidebarOpen && (
            <button aria-label="Expand sidebar" title="Expand sidebar" onClick={toggleSidebar} className={railBtn}><PanelLeftOpen size={18} /></button>
          )}
        </div>

        <div className="mt-auto flex flex-col items-center gap-1.5">
          <button aria-label="Toggle theme" title="Toggle theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} className={railBtn}>
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <button aria-label="Settings" title="Settings" onClick={() => setPanel('settings')} className={cn(railBtn, panel === 'settings' && 'bg-bubble text-fg')}>
            <Settings size={17} />
          </button>
          <ProfileMenu />
        </div>
      </nav>

      {/* Collapsible chat & project list */}
      {sidebarOpen && (
        <aside style={{ width }} className="relative flex h-full shrink-0 flex-col bg-side text-sm max-md:absolute max-md:left-12 max-md:z-20 max-md:h-full max-md:!w-72 max-md:shadow-xl">
          <div role="separator" aria-label="Resize sidebar" title="Drag to resize" onPointerDown={startResize} className="absolute right-0 top-0 z-20 h-full w-1.5 cursor-col-resize hover:bg-accent/25 max-md:hidden" />
          <div className="flex h-12 items-center justify-between px-3">
            <span className="font-semibold tracking-tight">BrandPilot <span className="text-muted">AI</span></span>
            <div className="flex items-center gap-1">
              <button aria-label="Search chats" title="Search chats" onClick={() => setSearching((s) => !s)} className="rounded-lg p-1.5 text-muted hover:bg-bubble hover:text-fg"><Search size={16} /></button>
              <button aria-label="Collapse sidebar" title="Collapse sidebar" onClick={toggleSidebar} className="rounded-lg p-1.5 text-muted hover:bg-bubble hover:text-fg"><PanelLeftClose size={16} /></button>
            </div>
          </div>

          <div className="space-y-1 px-2">
            <button onClick={() => newChat(null)} className="flex w-full items-center gap-2 rounded-lg border border-border/80 bg-bubble/60 px-2.5 py-1.5 text-xs font-medium text-fg hover:bg-bubble">
              <Plus size={14} /> New Conversation
            </button>
            <button onClick={() => setView('automations')} className={cn('flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-muted hover:bg-bubble/60 hover:text-fg', view === 'automations' && 'bg-bubble text-fg')}>
              <Workflow size={14} /> Automations
            </button>
            <button onClick={() => setView('assets')} className={cn('flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-muted hover:bg-bubble/60 hover:text-fg', view === 'assets' && 'bg-bubble text-fg')}>
              <Library size={14} /> Asset Library
            </button>
            {searching && (
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search conversations…"
                className="w-full rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs outline-none focus:border-muted"
              />
            )}
          </div>

          <div className="mt-2 flex-1 overflow-y-auto px-2 pb-3">
            {pinned.length > 0 && (
              <>
                <div className="px-2 pb-1 pt-2 text-[11px] font-medium text-muted">Pinned</div>
                {pinned.map((t) => <ThreadRow key={t.id} t={t} />)}
              </>
            )}

            <div className="mt-2 flex items-center justify-between px-2 py-1 text-[11px] font-medium text-muted">
              <span>Projects</span>
              <button aria-label="New project" title="New project" onClick={addProject} className="hover:text-fg"><FolderPlus size={13} /></button>
            </div>
            {projects.length === 0 && <p className="px-2.5 py-1 text-[11px] text-muted">No projects yet</p>}
            <div className="space-y-1.5">
              {projects.map((p) => {
                const pt = live.filter((t) => t.projectId === p.id)
                const isOpen = open[p.id] ?? true
                return (
                  <div key={p.id}>
                    <div className="group flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-muted hover:bg-bubble/50 hover:text-fg">
                      <button className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => setOpen((o) => ({ ...o, [p.id]: !isOpen }))}>
                        <Folder size={13} className="shrink-0" />
                        <span className="truncate font-medium">{p.name}</span>
                      </button>
                      <button aria-label="New conversation in project" title="New conversation" className="hidden opacity-70 hover:opacity-100 group-hover:block" onClick={() => { newChat(p.id); setOpen((o) => ({ ...o, [p.id]: true })) }}><Plus size={13} /></button>
                      <button aria-label="Toggle project files" title="Files & Automations" className="hidden opacity-70 hover:opacity-100 group-hover:block" onClick={() => setOpen((o) => ({ ...o, [p.id]: !isOpen }))}>{isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</button>
                    </div>
                    {isOpen && (
                      <div className="mt-0.5 space-y-0.5 pl-1">
                        {pt.length ? pt.map((t) => <ThreadRow key={t.id} t={t} />) : <p className="px-2.5 py-1 text-[11px] text-muted/70">No conversations yet</p>}
                        {(automations.filter((a) => a.projectId === p.id).length > 0 || p.files.length > 0) && (
                          <details className="px-2 pt-0.5 text-[11px] text-muted">
                            <summary className="cursor-pointer select-none py-0.5 hover:text-fg">Files &amp; Automations</summary>
                            <div className="ml-1 border-l border-border pl-1.5 pt-1">
                              <FileTree projectId={p.id} />
                              {automations
                                .filter((a) => a.projectId === p.id)
                                .map((a) => (
                                  <button
                                    key={a.id}
                                    onClick={() => openAutomation(a.id)}
                                    className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1 text-left text-[11px] hover:bg-bubble/70"
                                  >
                                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${a.active ? 'bg-emerald-400' : 'bg-muted'}`} />
                                    <span className="truncate">{a.name}</span>
                                  </button>
                                ))}
                            </div>
                          </details>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="px-2 pb-1 pt-4 text-[11px] font-medium text-muted">Recents</div>
            <div className="space-y-0.5">
              {recent.length ? recent.map((t) => <ThreadRow key={t.id} t={t} />) : <p className="px-2.5 py-1 text-[11px] text-muted">{q ? 'No matches' : 'No conversations yet'}</p>}
            </div>

            {archived.length > 0 && (
              <>
                <button className="px-2 pb-1 pt-4 text-xs font-medium text-muted" onClick={() => setShowArchived((s) => !s)}>Archived ({archived.length})</button>
                {showArchived && archived.map((t) => <ThreadRow key={t.id} t={t} />)}
              </>
            )}
          </div>
        </aside>
      )}
    </div>
  )
}

function ProfileMenu() {
  const { user, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const setPanel = useApp((s) => s.setPanel)
  const label = user?.email ?? 'Account'
  return (
    <div className="relative">
      {open && (
        <div className="fixed bottom-12 left-14 z-40 w-60 rounded-xl border border-border bg-panel p-2 text-sm shadow-2xl">
          <p className="truncate px-2 py-1 text-xs text-muted">{user ? `Signed in as ${user.email}` : 'Not signed in'}</p>
          <button className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-bubble" onClick={() => { setPanel('settings'); setOpen(false) }}><Settings size={14} /> Settings</button>
          {user && <button className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-bubble" onClick={() => { setOpen(false); void signOut() }}><LogOut size={14} /> Sign out</button>}
        </div>
      )}
      <button onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} title={label} className="flex h-8 w-8 items-center justify-center rounded-full bg-bubble text-xs font-medium text-fg hover:ring-1 hover:ring-muted">
        {user ? label[0].toUpperCase() : <UserRound size={14} />}
      </button>
    </div>
  )
}
