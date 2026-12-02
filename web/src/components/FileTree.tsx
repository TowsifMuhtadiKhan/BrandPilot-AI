import { useRef, useState } from 'react'
import { ChevronDown, ChevronRight, FilePlus, FileText, Folder, FolderOpen, FolderPlus, Trash2, Upload } from 'lucide-react'
import { useApp } from '@/store/useApp'
import { askConfirm, askText } from '@/lib/dialog'
import type { ProjectFile } from '@/lib/projectFiles'
import { cn } from '@/lib/utils'

/** Nested file/folder tree shown under a project in the sidebar. */
export function FileTree({ projectId }: { projectId: string }) {
  const { projects, activeFile, openFile, addFile, deleteFile, toast } = useApp()
  const project = projects.find((p) => p.id === projectId)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [filesOpen, setFilesOpen] = useState(true)
  const upload = useRef<HTMLInputElement>(null)
  const uploadParent = useRef<string | null>(null)
  if (!project) return null
  const files = project.files

  const newFile = async (parentId: string | null) => {
    const n = await askText('New file', 'File name')
    if (!n) return
    const id = addFile(projectId, n, '', parentId)
    if (parentId) setOpen((o) => ({ ...o, [parentId]: true }))
    openFile(projectId, id)
  }
  const newFolder = async (parentId: string | null) => {
    const n = await askText('New folder', 'Folder name')
    if (!n) return
    const id = addFile(projectId, n, '', parentId, true)
    setOpen((o) => ({ ...o, [id]: true, ...(parentId ? { [parentId]: true } : {}) }))
  }
  const importFile = async (f: File) => {
    if (!/\.(txt|md|markdown|csv|json)$/i.test(f.name) || f.size > 200_000) return toast('Only text files (.txt, .md, .csv, .json) up to 200 KB can be imported.', 'warn')
    const parent = uploadParent.current
    const id = addFile(projectId, f.name.replace(/\.[^.]+$/, ''), await f.text(), parent)
    if (parent) setOpen((o) => ({ ...o, [parent]: true }))
    openFile(projectId, id)
  }
  const icon = 'opacity-60 hover:opacity-100'

  const render = (parentId: string | null, depth: number): React.ReactNode =>
    files
      .filter((f) => (f.parentId ?? null) === parentId)
      .sort((a, b) => Number(!!b.folder) - Number(!!a.folder) || Number(b.system) - Number(a.system) || a.name.localeCompare(b.name))
      .map((f: ProjectFile) => {
        const pad = { paddingLeft: 8 + depth * 14 }
        if (f.folder) {
          const isOpen = open[f.id] ?? false
          return (
            <div key={f.id}>
              <div className="group flex items-center gap-1 rounded-lg py-1 pr-2 hover:bg-border/50" style={pad}>
                <button className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => setOpen((o) => ({ ...o, [f.id]: !isOpen }))}>
                  {isOpen ? <FolderOpen size={14} className="text-muted" /> : <Folder size={14} className="text-muted" />}
                  <span className="truncate">{f.name}</span>
                </button>
                <span className="hidden gap-1.5 group-hover:flex">
                  <button aria-label="New file in folder" className={icon} onClick={() => newFile(f.id)}><FilePlus size={13} /></button>
                  <button aria-label="New subfolder" className={icon} onClick={() => newFolder(f.id)}><FolderPlus size={13} /></button>
                  <button aria-label="Delete folder" className={icon} onClick={async () => { if (await askConfirm(`Delete folder "${f.name}" and everything inside?`)) deleteFile(projectId, f.id) }}><Trash2 size={13} /></button>
                </span>
              </div>
              {isOpen && (render(f.id, depth + 1) || <p className="py-1 text-xs text-muted" style={{ paddingLeft: 8 + (depth + 1) * 14 }}>Empty</p>)}
            </div>
          )
        }
        const active = activeFile?.fileId === f.id
        return (
          <button key={f.id} onClick={() => openFile(projectId, f.id)} style={pad} className={cn('flex w-full items-center gap-1.5 rounded-lg py-1 pr-2 text-left hover:bg-border/50', active && 'bg-border/70')}>
            <FileText size={14} className="shrink-0 text-muted" />
            <span className="truncate">{f.name}</span>
          </button>
        )
      })

  return (
    <div className="mb-1">
      <div className="group flex items-center justify-between py-1 pl-2 pr-2 text-xs text-muted">
        <button className="flex items-center gap-1 uppercase tracking-wide" onClick={() => setFilesOpen((o) => !o)}>
          {filesOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />} Files
        </button>
        <span className="hidden gap-1.5 group-hover:flex">
          <button aria-label="New file" title="New file" className={icon} onClick={() => newFile(null)}><FilePlus size={13} /></button>
          <button aria-label="New folder" title="New folder" className={icon} onClick={() => newFolder(null)}><FolderPlus size={13} /></button>
          <button aria-label="Import text file" title="Import .txt / .md" className={icon} onClick={() => { uploadParent.current = null; upload.current?.click() }}><Upload size={13} /></button>
        </span>
        <input ref={upload} type="file" hidden accept=".txt,.md,.markdown,.csv,.json" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = '' }} />
      </div>
      {filesOpen && <div>{render(null, 0)}</div>}
    </div>
  )
}
