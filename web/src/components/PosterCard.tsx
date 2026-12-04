import { useEffect, useRef, useState } from 'react'
import { BookmarkCheck, BookmarkPlus, Download, Loader2, Sparkles, Upload, X } from 'lucide-react'
import { nanoid } from 'nanoid'
import type { Card } from '@/ai/cards'
import { generateImage, routeProvider } from '@/ai/router'
import { useProviders } from '@/ai/providers'
import { useApp, type PosterDraft } from '@/store/useApp'
import { QuickConnectCard } from './ProvidersPanel'
import { VoiceTextarea } from './VoiceTextarea'

const input = 'w-full rounded-lg border border-border bg-bg px-2.5 py-1.5 text-xs outline-none focus:border-muted'
const btn = 'inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg disabled:opacity-40'
const ghost = 'inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-bubble disabled:opacity-40'

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lineH: number) {
  const words = text.split(/\s+/)
  let line = ''
  let cy = y
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, cy)
      line = w
      cy += lineH
    } else line = test
  }
  if (line) ctx.fillText(line, x, cy)
  return cy + lineH
}

function drawPoster(canvas: HTMLCanvasElement, d: PosterDraft) {
  const ctx = canvas.getContext('2d')!
  const W = canvas.width
  const H = canvas.height
  const layout = d.layout ?? 'bold_bottom'

  const drawLogo = () => {
    if (!d.logoUrl) return
    const logo = new Image()
    logo.onload = () => {
      const max = 128
      const scale = Math.min(max / logo.width, max / logo.height, 1)
      ctx.drawImage(logo, 56, 48, logo.width * scale, logo.height * scale)
    }
    logo.src = d.logoUrl
  }

  const fontStack = /[\u0980-\u09FF]/.test(`${d.headline} ${d.subtext} ${d.cta}`)
    ? '"Noto Sans Bengali", "Hind Siliguri", Inter, system-ui, sans-serif'
    : 'Inter, "Noto Sans Bengali", system-ui, sans-serif'

  const drawOverlay = () => {
    if (layout === 'clean_frame') {
      if (!d.bgUrl && d.headline) {
        ctx.fillStyle = 'rgba(255,255,255,0.72)'
        ctx.font = `600 34px ${fontStack}`
        ctx.textAlign = 'center'
        wrapText(ctx, d.headline, W / 2, H / 2, W - 160, 44)
        ctx.textAlign = 'left'
      }
      drawLogo()
      return
    }

    if (layout === 'minimal_center') {
      ctx.fillStyle = 'rgba(0,0,0,0.48)'
      ctx.fillRect(0, 0, W, H)
      ctx.textAlign = 'center'
      ctx.fillStyle = '#ffffff'
      ctx.font = `bold 58px ${fontStack}`
      let y = wrapText(ctx, d.headline, W / 2, H * 0.42, W - 160, 68)
      if (d.subtext) {
        ctx.fillStyle = 'rgba(255,255,255,0.88)'
        ctx.font = `400 28px ${fontStack}`
        y = wrapText(ctx, d.subtext, W / 2, y + 16, W - 180, 38)
      }
      if (d.cta) {
        ctx.font = `600 26px ${fontStack}`
        const bw = ctx.measureText(d.cta).width + 64
        const by = Math.min(H - 110, y + 28)
        ctx.fillStyle = d.color
        ctx.beginPath()
        ctx.roundRect((W - bw) / 2, by, bw, 56, 28)
        ctx.fill()
        ctx.fillStyle = '#111111'
        ctx.fillText(d.cta, W / 2, by + 37)
      }
      ctx.textAlign = 'left'
      drawLogo()
      return
    }

    if (layout === 'top_banner') {
      const g = ctx.createLinearGradient(0, 0, 0, H * 0.6)
      g.addColorStop(0, 'rgba(0,0,0,0.86)')
      g.addColorStop(1, 'rgba(0,0,0,0.05)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, W, H)
      const startY = d.logoUrl ? 210 : 84
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 54px Inter, system-ui, sans-serif'
      let y = wrapText(ctx, d.headline, 64, startY, W - 128, 64)
      if (d.subtext) {
        ctx.fillStyle = 'rgba(255,255,255,0.88)'
        ctx.font = '400 28px Inter, system-ui, sans-serif'
        y = wrapText(ctx, d.subtext, 64, y + 12, W - 128, 38)
      }
      if (d.cta) {
        ctx.font = '600 26px Inter, system-ui, sans-serif'
        const bw = ctx.measureText(d.cta).width + 56
        const by = Math.min(H - 96, y + 22)
        ctx.fillStyle = d.color
        ctx.beginPath()
        ctx.roundRect(64, by, bw, 54, 27)
        ctx.fill()
        ctx.fillStyle = '#111111'
        ctx.fillText(d.cta, 92, by + 36)
      }
      drawLogo()
      return
    }

    // Default: bold_bottom
    const g = ctx.createLinearGradient(0, H * 0.35, 0, H)
    g.addColorStop(0, 'rgba(0,0,0,0.05)')
    g.addColorStop(1, 'rgba(0,0,0,0.84)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)

    ctx.fillStyle = d.color
    ctx.fillRect(0, 0, W, 10)

    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 56px Inter, system-ui, sans-serif'
    let y = wrapText(ctx, d.headline, 64, H - 280, W - 128, 66)

    if (d.subtext) {
      ctx.fillStyle = 'rgba(255,255,255,0.88)'
      ctx.font = '400 28px Inter, system-ui, sans-serif'
      y = wrapText(ctx, d.subtext, 64, y + 12, W - 128, 38)
    }

    if (d.cta) {
      ctx.font = '600 26px Inter, system-ui, sans-serif'
      const tw = ctx.measureText(d.cta).width
      const bw = tw + 56
      const bh = 56
      const by = Math.min(H - 96, y + 20)
      ctx.fillStyle = d.color
      ctx.beginPath()
      ctx.roundRect(64, by, bw, bh, 28)
      ctx.fill()
      ctx.fillStyle = '#111111'
      ctx.fillText(d.cta, 92, by + 37)
    }
    drawLogo()
  }

  if (d.bgUrl) {
    const img = new Image()
    img.onload = () => {
      ctx.clearRect(0, 0, W, H)
      ctx.drawImage(img, 0, 0, W, H)
      drawOverlay()
    }
    img.src = d.bgUrl
  } else {
    const grad = ctx.createLinearGradient(0, 0, W, H)
    grad.addColorStop(0, '#171717')
    grad.addColorStop(1, '#262626')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, W, H)
    drawOverlay()
  }
}

async function generateWithProgress(draftId: string, threadId: string) {
  const { posterDrafts, upsertPosterDraft } = useApp.getState()
  const d = posterDrafts[draftId]
  if (!d) return
  const route = routeProvider('image')
  if (!route) {
    upsertPosterDraft(draftId, { needCf: true })
    return
  }

  const taskId = nanoid(10)
  const s1 = nanoid(6)
  const s2 = nanoid(6)
  const s3 = nanoid(6)
  const t0 = Date.now()
  useApp.setState((s) => ({
    tasks: [
      {
        id: taskId,
        threadId,
        projectId: d.projectId,
        name: `Create "${d.title}"`,
        status: 'in_progress',
        activeMs: 0,
        createdAt: t0,
        startedAt: t0,
        runStartedAt: t0,
        steps: [
          { id: s1, title: 'Understanding requirements & brand context', prompt: d.prompt, status: 'in_progress', startedAt: t0 },
          { id: s2, title: 'Creative concept, prompt & image generation', prompt: d.prompt, status: 'queued' },
          { id: s3, title: 'Quality control & brand composition', prompt: '', status: 'queued' },
        ],
        events: [
          { at: t0, text: `Queued local 9-agent pipeline (${route.provider})` },
        ],
      },
      ...s.tasks,
    ],
    taskPanel: { ...s.taskPanel, open: true },
  }))

  upsertPosterDraft(draftId, { needCf: false, busy: true, err: null, stage: 1, stageLabel: 'Creating image…', progress: 35 })
  try {
    const cleanPrompt = d.prompt.trim()
    const r = await generateImage(cleanPrompt, route.provider)
    const done = Date.now()
    upsertPosterDraft(draftId, { bgUrl: r.dataUrl, usedModel: r.model, busy: false, progress: 100, stage: 10, stageLabel: 'Poster ready' })
    useApp.setState((s) => ({
      tasks: s.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: 'completed',
              endedAt: done,
              activeMs: done - t0,
              runStartedAt: undefined,
              steps: t.steps.map((st) => ({ ...st, status: 'completed', endedAt: done })),
              events: [...t.events, { at: done, text: `Generated image with ${r.model} (${route.provider})` }],
            }
          : t,
      ),
    }))
  } catch (e) {
    const errAt = Date.now()
    const msg = (e as Error).message
    upsertPosterDraft(draftId, { busy: false, err: msg, stageLabel: msg })
    useApp.setState((s) => ({
      tasks: s.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: 'failed',
              endedAt: errAt,
              activeMs: errAt - t0,
              runStartedAt: undefined,
              steps: t.steps.map((st) => (st.id === s2 ? { ...st, status: 'failed', error: msg, endedAt: errAt } : st)),
              events: [...t.events, { at: errAt, text: `Failed: ${msg}`, level: 'error' }],
            }
          : t,
      ),
    }))
  }
}

/** Module-level guard so React StrictMode double-mounts never trigger duplicate image generations. */
const autoTriggered = new Set<string>()

export function PosterStudioCard({
  card,
  draftId,
  threadId = '',
  createdAt = 0,
  projectId = null,
}: {
  card: Extract<Card, { type: 'poster_studio' }>
  draftId: string
  threadId?: string
  createdAt?: number
  defaultLogo?: string | null
  projectId?: string | null
}) {
  useProviders()
  const { posterDrafts, upsertPosterDraft, addAsset, toast } = useApp()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [saved, setSaved] = useState(false)

  const draft = posterDrafts[draftId]

  useEffect(() => {
    if (!draft) {
      upsertPosterDraft(draftId, {
        id: draftId,
        title: card.title,
        layout: 'clean_frame',
        prompt: card.imagePrompt,
        headline: card.headline || card.title,
        subtext: card.subtext,
        cta: card.cta,
        color: card.brandColor || '#84cc16',
        bgUrl: null,
        logoUrl: null,
        usedModel: '',
        projectId,
        busy: false,
        err: null,
        needCf: false,
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftId])

  useEffect(() => {
    if (!draft || draft.bgUrl || draft.busy || draft.err || autoTriggered.has(draftId)) return
    // Auto-generate for a freshly created poster message (< 2m old), never when revisiting old chats.
    const isFresh = createdAt > 0 && Date.now() - createdAt < 120_000
    if (!isFresh) return
    if (routeProvider('image')) {
      autoTriggered.add(draftId)
      void generateWithProgress(draftId, threadId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.id])

  useEffect(() => {
    if (canvasRef.current && draft) drawPoster(canvasRef.current, draft)
  }, [draft])

  if (!draft) return null

  const download = () => {
    const c = canvasRef.current
    if (!c) return
    const a = document.createElement('a')
    a.download = `${(draft.headline || 'poster').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`
    a.href = c.toDataURL('image/png', 0.92)
    a.click()
  }

  const saveToLibrary = () => {
    const c = canvasRef.current
    if (!c) return
    addAsset({
      projectId: draft.projectId,
      kind: 'poster',
      name: draft.headline || draft.title || 'Branded Poster',
      dataUrl: c.toDataURL('image/jpeg', 0.88),
      prompt: draft.prompt,
      model: draft.usedModel || 'template',
    })
    setSaved(true)
    toast('Saved poster to Asset Library', 'ok')
  }

  return (
    <div className="my-3 max-w-sm">
      {draft.needCf && (
        <QuickConnectCard
          providerId="cloudflare"
          reason="Connect Cloudflare Workers AI (free tier: 10,000 neurons/day) to generate the AI background image."
          onConnected={() => void generateWithProgress(draftId, threadId)}
        />
      )}

      {draft.busy && !draft.bgUrl ? (
        <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-bubble">
          <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-bubble via-panel to-bubble" />
          <div className="relative flex h-full flex-col items-center justify-center gap-2.5 px-4 text-center text-xs text-muted">
            <Loader2 size={20} className="animate-spin text-fg/70" />
            <span className="font-medium text-fg/80">Creating image…</span>
          </div>
        </div>
      ) : draft.err && !draft.bgUrl ? (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-400">
          <p>{draft.err}</p>
          <button
            type="button"
            onClick={() => void generateWithProgress(draftId, threadId)}
            className="mt-2 inline-flex items-center gap-1 rounded-lg bg-bubble px-2.5 py-1 text-fg hover:bg-panel"
          >
            <Sparkles size={12} /> Try again
          </button>
        </div>
      ) : (
        <>
          <div className="group relative overflow-hidden rounded-2xl bg-bubble">
            <canvas ref={canvasRef} width={1024} height={1024} className="block aspect-square w-full" />
            {draft.busy && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/55 px-4 text-center text-xs text-white backdrop-blur-[2px]">
                <Loader2 size={20} className="animate-spin" />
                <span className="font-medium">Updating image…</span>
              </div>
            )}
          </div>

          {draft.bgUrl && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button type="button" className={ghost} onClick={download} aria-label="Download PNG">
                <Download size={12} /> Download
              </button>
              <button type="button" className={ghost} onClick={saveToLibrary}>
                {saved ? <BookmarkCheck size={12} className="text-emerald-400" /> : <BookmarkPlus size={12} />}
                {saved ? 'Saved' : 'Save'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

/** Contextual right-side editor opened when clicking Customize on any generated poster (controls + live progress, no duplicate preview). */
export function PosterEditorPanel() {
  const { editingPosterId, posterDrafts, upsertPosterDraft, setEditingPoster, addAsset, toast, activeThreadId } = useApp()
  const logoInput = useRef<HTMLInputElement>(null)
  const draft = editingPosterId ? posterDrafts[editingPosterId] : null

  if (!editingPosterId || !draft) return null

  const update = (patch: Partial<PosterDraft>) => upsertPosterDraft(editingPosterId, patch)
  const onLogo = (f: File) => {
    const r = new FileReader()
    r.onload = () => update({ logoUrl: String(r.result) })
    r.readAsDataURL(f)
  }
  const exportPoster = (fmt: 'png' | 'jpeg', saveOnly = false) => {
    const c = document.createElement('canvas')
    c.width = 1024
    c.height = 1024
    drawPoster(c, draft)
    setTimeout(() => {
      const url = c.toDataURL(`image/${fmt}`, 0.92)
      if (saveOnly) {
        addAsset({ projectId: draft.projectId, kind: 'poster', name: draft.headline || draft.title, dataUrl: url, prompt: draft.prompt, model: draft.usedModel || 'template' })
        toast('Saved to Asset Library', 'ok')
      } else {
        const a = document.createElement('a')
        a.download = `${(draft.headline || 'poster').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${fmt === 'png' ? 'png' : 'jpg'}`
        a.href = url
        a.click()
      }
    }, 80)
  }

  const pct = draft.busy ? (draft.progress ?? 15) : draft.bgUrl ? 100 : 25
  const statusLabel = draft.busy
    ? `${draft.stage ? `Stage ${draft.stage}/10: ` : ''}${draft.stageLabel ?? 'Processing locally…'}`
    : draft.err
      ? 'Generation failed'
      : draft.bgUrl
        ? `Ready${draft.qualityScore != null ? ` · QC ${draft.qualityScore}/100` : ''}`
        : 'Template ready (click Generate AI for local ComfyUI)'

  const taskPanel = useApp((s) => s.taskPanel)
  const setTaskPanel = useApp((s) => s.setTaskPanel)
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault()
    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'col-resize'
    const move = (ev: PointerEvent) => setTaskPanel({ width: Math.min(560, Math.max(260, window.innerWidth - ev.clientX)) })
    const up = () => {
      document.body.style.userSelect = ''
      document.body.style.cursor = ''
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return (
    <aside style={{ width: taskPanel.width }} className="relative m-2 ml-0 mt-0 h-[calc(100%-8px)] shrink-0 overflow-y-auto rounded-xl bg-side p-4 max-md:absolute max-md:right-0 max-md:z-20 max-md:!w-[88vw] max-md:shadow-xl">
      <div role="separator" aria-label="Resize panel" title="Drag to resize" onPointerDown={startResize} className="absolute left-0 top-0 z-20 h-full w-2 cursor-col-resize rounded-l-xl hover:bg-accent/25 max-md:hidden" />
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold">Customize Poster</h2>
        <button aria-label="Close editor" onClick={() => setEditingPoster(null)} className="text-muted hover:text-fg"><X size={16} /></button>
      </div>

      {/* Live backend SSE progress bar */}
      <div className="mb-4 rounded-xl border border-border bg-bg p-2.5 text-xs">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="truncate font-medium text-fg">{statusLabel}</span>
          <span className="tabular-nums text-[11px] text-muted">{pct}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
          <div className={`h-full rounded-full transition-all ${draft.err ? 'bg-red-500' : draft.busy ? 'bg-amber-400' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} />
        </div>
        {draft.seed && (
          <p className="mt-1.5 text-[10px] text-muted">
            Model: {draft.usedModel || 'local'} · Seed: {draft.seed}
          </p>
        )}
        {draft.qualityNotes && (
          <p className="mt-1 text-[10px] text-muted">{draft.qualityNotes}</p>
        )}
      </div>

      <div className="space-y-2.5">
        <div>
          <label className="mb-1 block text-[11px] text-muted">Platform Dimensions</label>
          <select className={input} value={draft.platform ?? 'square'} onChange={(e) => update({ platform: e.target.value as PosterDraft['platform'] })}>
            <option value="square">Square (1080×1080)</option>
            <option value="facebook">Facebook Post (1200×630)</option>
            <option value="instagram_portrait">Instagram Portrait (1080×1350)</option>
            <option value="story">Story / Reel (1080×1920)</option>
            <option value="linkedin">LinkedIn Post (1200×627)</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-muted">Layout style</label>
          <select className={input} value={draft.layout ?? 'bold_bottom'} onChange={(e) => update({ layout: e.target.value as PosterDraft['layout'] })}>
            <option value="bold_bottom">Bold Bottom (Headline + CTA)</option>
            <option value="minimal_center">Minimal Center</option>
            <option value="top_banner">Top Banner</option>
            <option value="clean_frame">Clean Image + Logo Only</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-muted">AI image prompt</label>
          <VoiceTextarea className={input} rows={3} value={draft.prompt} onChange={(prompt) => update({ prompt })} />
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-muted">Headline</label>
          <input className={input} value={draft.headline} onChange={(e) => update({ headline: e.target.value })} />
        </div>
        <div>
          <label className="mb-1 block text-[11px] text-muted">Subtext</label>
          <input className={input} value={draft.subtext} onChange={(e) => update({ subtext: e.target.value })} />
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <div>
            <label className="mb-1 block text-[11px] text-muted">Call to action</label>
            <input className={input} value={draft.cta} onChange={(e) => update({ cta: e.target.value })} />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-muted">Color</label>
            <input type="color" value={draft.color} onChange={(e) => update({ color: e.target.value })} className="h-8 w-11 cursor-pointer rounded border border-border bg-bg p-0.5" />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-1">
          <button type="button" className={btn} disabled={draft.busy} onClick={() => void generateWithProgress(editingPosterId, activeThreadId ?? '')}>
            {draft.busy ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
            {draft.bgUrl ? 'Regenerate' : 'Generate AI'}
          </button>
          <button type="button" className={ghost} onClick={() => logoInput.current?.click()}>
            <Upload size={12} /> {draft.logoUrl ? 'Change logo' : 'Logo'}
          </button>
          <input ref={logoInput} type="file" hidden accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) onLogo(f); e.target.value = '' }} />
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={ghost} onClick={() => exportPoster('jpeg', true)}>
            <BookmarkPlus size={12} /> Save to Assets
          </button>
          <button type="button" className={ghost} onClick={() => exportPoster('png')}><Download size={12} /> PNG</button>
          <button type="button" className={ghost} onClick={() => exportPoster('jpeg')}><Download size={12} /> JPG</button>
        </div>
      </div>
    </aside>
  )
}
