import { useEffect } from 'react'
import { Loader2 } from 'lucide-react'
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
    <div className="relative flex h-full overflow-hidden">
      <Sidebar />
      {view === 'assets' ? <AssetLibrary /> : view === 'automations' ? <AutomationsView /> : activeFile ? <FileEditor /> : <Chat />}
      {editingPosterId ? <PosterEditorPanel /> : <TaskPanel />}
      <RightPanel />
      <Toasts />
      <DialogHost />
    </div>
  )
}
