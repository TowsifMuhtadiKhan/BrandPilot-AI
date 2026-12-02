import { useRef, useState } from 'react'
import { ArrowLeft, Download, ImagePlus, Library, MessageSquarePlus, Search, Trash2, Upload } from 'lucide-react'
import { useApp, type Asset } from '@/store/useApp'
import { askConfirm } from '@/lib/dialog'

export function AssetLibrary() {
  const { assets, projects, addAsset, deleteAsset, setView, attachComposerImage, toast } = useApp()
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<'all' | Asset['kind']>('all')
  const [projectFilter, setProjectFilter] = useState<string>('all')
  const [uploadKind, setUploadKind] = useState<Asset['kind']>('logo')
  const fileRef = useRef<HTMLInputElement>(null)

  const filtered = assets.filter((a) => {
    if (kind !== 'all' && a.kind !== kind) return false
    if (projectFilter !== 'all' && (a.projectId ?? 'none') !== projectFilter) return false
    if (q.trim() && !`${a.name} ${a.prompt ?? ''}`.toLowerCase().includes(q.toLowerCase())) return false
    return true
  })

  const onUpload = (files: FileList | null) => {
    if (!files) return
    Array.from(files).forEach((f) => {
      if (!f.type.startsWith('image/')) return
      const r = new FileReader()
      r.onload = () => {
        addAsset({
          projectId: projectFilter !== 'all' && projectFilter !== 'none' ? projectFilter : null,
          kind: uploadKind,
          name: f.name.replace(/\.[^.]+$/, ''),
          dataUrl: String(r.result),
        })
        toast(`Added "${f.name}" to Asset Library`, 'ok')
      }
      r.readAsDataURL(f)
    })
  }

  const reuseInChat = (a: Asset) => {
    attachComposerImage(a.dataUrl)
    setView('chat')
    toast(`Attached "${a.name}" to chat composer`, 'info')
  }

  const download = (a: Asset) => {
    const el = document.createElement('a')
    el.download = `${a.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`
    el.href = a.dataUrl
    el.click()
  }

  return (
    <main className="flex h-full min-w-0 flex-1 flex-col">
      <header className="flex h-12 items-center gap-3 border-b border-border px-4 text-sm">
        <Library size={16} />
        <span className="font-semibold">Asset Library</span>
        <span className="text-xs text-muted">({assets.length} item{assets.length === 1 ? '' : 's'})</span>
        <button onClick={() => setView('chat')} className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs hover:bg-bubble">
          <ArrowLeft size={12} /> Back to chat
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-5">
        <div className="mx-auto max-w-5xl space-y-4">
          {/* Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search size={14} className="absolute left-3 top-2.5 text-muted" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search assets…"
                className="w-full rounded-xl border border-border bg-panel py-2 pl-8 pr-3 text-xs outline-none focus:border-muted"
              />
            </div>

            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="rounded-xl border border-border bg-panel px-3 py-2 text-xs outline-none"
            >
              <option value="all">All projects</option>
              <option value="none">General (no project)</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>

            <select
              value={uploadKind}
              onChange={(e) => setUploadKind(e.target.value as Asset['kind'])}
              className="rounded-xl border border-border bg-panel px-2.5 py-2 text-xs outline-none"
            >
              <option value="logo">Upload as Logo</option>
              <option value="reference">Upload as Reference</option>
              <option value="image">Upload as Image</option>
            </select>

            <button
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-medium text-accent-fg"
            >
              <Upload size={13} /> Upload asset
            </button>
            <input ref={fileRef} type="file" hidden multiple accept="image/*" onChange={(e) => { onUpload(e.target.files); e.target.value = '' }} />
          </div>

          {/* Category pills */}
          <div className="flex flex-wrap gap-1.5 text-xs">
            {([['all', 'All'], ['logo', 'Logos'], ['poster', 'Posters'], ['image', 'Images'], ['reference', 'References']] as const).map(([k, l]) => (
              <button
                key={k}
                onClick={() => setKind(k)}
                className={`rounded-full px-3 py-1 ${kind === k ? 'bg-accent font-medium text-accent-fg' : 'border border-border text-muted hover:text-fg'}`}
              >
                {l}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border py-16 text-center">
              <ImagePlus size={28} className="mb-2 text-muted" />
              <p className="text-sm font-medium">No assets yet</p>
              <p className="mt-1 max-w-sm text-xs text-muted">
                Upload your company logos or reference images here, or save generated posters directly from chat.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((a) => {
                const proj = projects.find((p) => p.id === a.projectId)
                return (
                  <div key={a.id} className="overflow-hidden rounded-2xl border border-border bg-panel">
                    <div className="aspect-square bg-bg">
                      <img src={a.dataUrl} alt={a.name} className="h-full w-full object-contain p-2" />
                    </div>
                    <div className="p-3">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">{a.name}</span>
                        <span className="ml-auto rounded-full border border-border px-2 py-0.5 text-[10px] uppercase text-muted">{a.kind}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {proj ? proj.name : 'General'} · {new Date(a.createdAt).toLocaleDateString()}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <button onClick={() => reuseInChat(a)} className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[11px] font-medium text-accent-fg">
                          <MessageSquarePlus size={11} /> Use in chat
                        </button>
                        <button onClick={() => download(a)} className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] hover:bg-bubble">
                          <Download size={11} />
                        </button>
                        <button
                          aria-label={`Delete ${a.name}`}
                          onClick={async () => { if (await askConfirm(`Delete "${a.name}" from Asset Library?`)) deleteAsset(a.id) }}
                          className="ml-auto inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] text-red-400 hover:bg-bubble"
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
