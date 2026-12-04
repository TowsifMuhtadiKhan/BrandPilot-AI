import { useEffect } from 'react'
import { Loader2, PanelRightOpen, Settings } from 'lucide-react'
import { useApp } from '@/store/useApp'
import { useAuth } from '@/store/useAuth'
import { useProviders } from '@/ai/providers'
import { Sidebar } from '@/components/Sidebar'
import { Chat } from '@/components/Chat'
import { FileEditor } from '@/components/FileEditor'
import { AssetLibrary } from '@/components/AssetLibrary'
import { AutomationsView } from '@/components/AutomationsView'
import { RightPanel } from '@/components/RightPanel'
import { TaskPanel, Toasts } from '@/components/TaskPanel'
import { PosterEditorPanel } from '@/components/PosterCard'
import { AuthScreen } from '@/components/AuthScreen'
import { DialogHost } from '@/components/Dialog'

function TopBreadcrumbBar() {
  const { projects, threads, activeThreadId, activeFile, view, taskPanel, setTaskPanel, setPanel } = useApp()
  const thread = threads.find((t) => t.id === activeThreadId)
  const project = projects.find((p) => p.id === (activeFile?.projectId ?? thread?.projectId))
  const leaf =
    view === 'assets'
      ? 'Asset Library'
      : view === 'automations'
        ? 'Automations'
        : activeFile
          ? 'Project File'
          : thread?.title ?? 'Workspace'

  return (
    <header className="flex h-10 shrink-0 items-center justify-between px-4 text-xs">
      <div className="flex min-w-0 items-center gap-1.5 truncate text-muted">
        <span className="font-medium text-fg">{project?.name ?? 'BrandPilot-AI'}</span>
        <span>/</span>
        <span className="truncate">{leaf}</span>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          onClick={() => setTaskPanel({ open: !taskPanel.open })}
          className="rounded-md p-1.5 text-muted hover:bg-bubble hover:text-fg"
          aria-label="Toggle right panel"
          title="Toggle right panel"
        >
          <PanelRightOpen size={15} />
        </button>
        <button
          onClick={() => setPanel('settings')}
          className="rounded-md p-1.5 text-muted hover:bg-bubble hover:text-fg"
          aria-label="Settings"
          title="Settings"
        >
          <Settings size={15} />
        </button>
      </div>
    </header>
  )
}

export default function App() {
  const theme = useApp((s) => s.theme)
  const activeFile = useApp((s) => s.activeFile)
  const view = useApp((s) => s.view)
  const editingPosterId = useApp((s) => s.editingPosterId)
  const { user, ready, recovery, init } = useAuth()
  useEffect(() => { void init() }, [init])
  useEffect(() => { if (user) void useProviders.getState().refresh() }, [user])
  useEffect(() => { document.documentElement.classList.toggle('dark', theme === 'dark') }, [theme])

  if (!ready) return <div className="flex h-full items-center justify-center"><Loader2 className="animate-spin text-muted" /></div>
  if (!user || recovery) return <AuthScreen />
  return (
    <div className="relative flex h-full overflow-hidden bg-side text-fg">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-side">
        <TopBreadcrumbBar />
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div className="m-2 mt-0 flex min-w-0 flex-1 overflow-hidden rounded-xl bg-bg">
            {view === 'assets' ? <AssetLibrary /> : view === 'automations' ? <AutomationsView /> : activeFile ? <FileEditor /> : <Chat />}
          </div>
          {editingPosterId ? <PosterEditorPanel /> : <TaskPanel />}
        </div>
      </div>
      <RightPanel />
      <Toasts />
      <DialogHost />
    </div>
  )
}
