import { useEffect, useRef, useState } from 'react'
import { useDialog } from '@/lib/dialog'

export function DialogHost() {
  const req = useDialog((s) => s.req)
  const [val, setVal] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { if (req) { setVal(req.defaultValue ?? ''); setTimeout(() => ref.current?.focus(), 0) } }, [req])
  if (!req) return null
  const close = (v: string | boolean | null) => { useDialog.setState({ req: null }); req.resolve(v) }
  const ok = () => close(req.kind === 'prompt' ? (val.trim() || null) : true)
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onMouseDown={(e) => e.target === e.currentTarget && close(req.kind === 'prompt' ? null : false)} onKeyDown={(e) => e.key === 'Escape' && close(req.kind === 'prompt' ? null : false)}>
      <div role="dialog" aria-modal="true" aria-label={req.title} className="w-full max-w-sm rounded-2xl border border-border bg-panel p-5 shadow-2xl">
        <h2 className="font-semibold">{req.title}</h2>
        {req.kind === 'prompt' && (
          <input ref={ref} value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok()} placeholder={req.label} className="mt-3 w-full rounded-xl border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent" />
        )}
        <div className="mt-5 flex justify-end gap-2 text-sm">
          <button onClick={() => close(req.kind === 'prompt' ? null : false)} className="rounded-full border border-border px-4 py-1.5 hover:bg-border/50">Cancel</button>
          <button autoFocus={req.kind === 'confirm'} onClick={ok} className={`rounded-full px-4 py-1.5 font-medium ${req.kind === 'confirm' && req.danger ? 'bg-red-500 text-white' : 'bg-accent text-accent-fg'}`}>{req.kind === 'confirm' ? (req.danger ? 'Delete' : 'Confirm') : 'Create'}</button>
        </div>
      </div>
    </div>
  )
}
