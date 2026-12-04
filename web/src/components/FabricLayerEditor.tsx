import { useEffect, useRef } from 'react'
import { Canvas, FabricImage, Rect, Textbox } from 'fabric'
import { Download, Layers, X } from 'lucide-react'
import type { PosterDraft } from '@/store/useApp'

export function FabricLayerEditor({ draft, onClose }: { draft: PosterDraft; onClose: () => void }) {
  const elRef = useRef<HTMLCanvasElement>(null)
  const fabricRef = useRef<Canvas | null>(null)

  useEffect(() => {
    const el = elRef.current
    if (!el) return
    const c = new Canvas(el, { width: 540, height: 540, backgroundColor: '#121214' })
    fabricRef.current = c

    const fontFamily = /[\u0980-\u09FF]/.test(`${draft.headline} ${draft.subtext}`)
      ? 'Noto Sans Bengali, Hind Siliguri, Inter, sans-serif'
      : 'Inter, Noto Sans Bengali, sans-serif'

    const addOverlays = async () => {
      if (draft.bgUrl) {
        try {
          const bg = await FabricImage.fromURL(draft.bgUrl, { crossOrigin: 'anonymous' })
          const scale = Math.max(540 / (bg.width || 540), 540 / (bg.height || 540))
          bg.set({ originX: 'left', originY: 'top', left: 0, top: 0, scaleX: scale, scaleY: scale, selectable: false })
          c.add(bg)
          c.sendObjectToBack(bg)
        } catch { /* ignore background load error */ }
      }

      if (draft.logoUrl) {
        try {
          const logo = await FabricImage.fromURL(draft.logoUrl, { crossOrigin: 'anonymous' })
          const scale = Math.min(84 / (logo.width || 84), 84 / (logo.height || 84), 1)
          logo.set({ originX: 'left', originY: 'top', left: 28, top: 24, scaleX: scale, scaleY: scale })
          c.add(logo)
        } catch { /* ignore logo load error */ }
      }

      const headline = new Textbox(draft.headline || 'Headline', {
        originX: 'left',
        originY: 'top',
        left: 32,
        top: 320,
        width: 476,
        fill: '#ffffff',
        fontSize: 30,
        fontWeight: 'bold',
        fontFamily,
      })
      c.add(headline)

      if (draft.subtext) {
        const sub = new Textbox(draft.subtext, {
          originX: 'left',
          originY: 'top',
          left: 32,
          top: 396,
          width: 476,
          fill: '#e4e4e7',
          fontSize: 17,
          fontFamily,
        })
        c.add(sub)
      }

      if (draft.cta) {
        const pillW = Math.min(440, Math.max(140, draft.cta.length * 10 + 40))
        const pill = new Rect({
          originX: 'left',
          originY: 'top',
          left: 32,
          top: 446,
          width: pillW,
          height: 36,
          rx: 18,
          ry: 18,
          fill: draft.color || '#84cc16',
        })
        const ctaText = new Textbox(draft.cta, {
          originX: 'left',
          originY: 'top',
          left: 48,
          top: 454,
          width: pillW - 32,
          fill: '#111111',
          fontSize: 15,
          fontWeight: '600',
          fontFamily,
        })
        c.add(pill, ctaText)
      }
      c.renderAll()
    }

    void addOverlays()
    return () => {
      void c.dispose()
      fabricRef.current = null
    }
  }, [draft])

  const exportPng = () => {
    const c = fabricRef.current
    if (!c) return
    const url = c.toDataURL({ format: 'png', multiplier: 2 })
    const a = document.createElement('a')
    a.download = `${(draft.headline || 'poster').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-layers.png`
    a.href = url
    a.click()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-2xl border border-border bg-panel p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Layers size={15} />
            <span>Interactive Poster Layers (Drag, Resize &amp; Double-Click Text)</span>
          </div>
          <button onClick={onClose} className="text-muted hover:text-fg" aria-label="Close layer editor">
            <X size={16} />
          </button>
        </div>
        <div className="flex justify-center overflow-hidden rounded-xl border border-border bg-bg p-2">
          <canvas ref={elRef} />
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-bubble">Close</button>
          <button onClick={exportPng} className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg">
            <Download size={12} /> Export High-Res PNG
          </button>
        </div>
      </div>
    </div>
  )
}
