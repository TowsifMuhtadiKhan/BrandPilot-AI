import { useState } from 'react'
import { ArrowDown, ArrowRight, Bot, Clock, FolderKanban, GitBranch, ImagePlus, Maximize2, Minimize2, Minus, Plus, Share2, ShieldCheck } from 'lucide-react'

export type NodeKey = 'trigger' | 'context' | 'ai' | 'image' | 'approval' | 'outbound'

interface Props {
  frequency: 'daily' | 'weekly' | 'manual'
  times: string[]
  projectName: string
  prompt: string
  includeImage: boolean
  requireApproval: boolean
  destination: 'facebook' | 'draft'
  fbPageName?: string
  selected: NodeKey | null
  fullWidth: boolean
  onToggleFullWidth: () => void
  onSelect: (k: NodeKey) => void
}

/** Visual 3-stage workflow diagram (Inbound -> Business Logic Flowchart -> Outbound) with arrows, zoom, and full-width toggle. */
export function WorkflowCanvas({
  frequency, times, projectName, prompt, includeImage, requireApproval, destination, fbPageName, selected, fullWidth, onToggleFullWidth, onSelect,
}: Props) {
  const [zoom, setZoom] = useState(100)

  const card = (key: NodeKey, badge: string, icon: React.ReactNode, title: string, desc: string, tone = 'border-border') => (
    <button
      type="button"
      onClick={() => onSelect(key)}
      className={`group w-full cursor-pointer rounded-xl border bg-bg p-3 text-left transition ${
        selected === key ? 'border-accent ring-1 ring-accent/50' : `${tone} hover:border-muted`
      }`}
    >
      <div className="flex items-center gap-1.5">
        <span className="text-muted">{icon}</span>
        <span className="truncate text-xs font-semibold text-fg">{title}</span>
        <span className="ml-auto shrink-0 rounded border border-border px-1.5 py-0.5 text-[9px] text-muted">{badge}</span>
      </div>
      <p className="mt-1 line-clamp-2 text-[11px] text-muted">{desc}</p>
      <p className="mt-1 text-[10px] text-muted/70 opacity-0 transition group-hover:opacity-100">Click to configure →</p>
    </button>
  )

  const timeSummary = frequency === 'manual' ? 'Manual Run' : `${frequency === 'daily' ? 'Daily' : 'Weekly'} · ${times.join(', ')}`
  const timeDesc = frequency === 'manual' ? 'Triggered on demand' : `Runs ${times.length}× per ${frequency === 'daily' ? 'day' : 'week'} automatically`

  return (
    <div className="rounded-xl border border-border bg-bg p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1.5 font-medium text-fg">
          <GitBranch size={13} /> Visual Workflow Canvas
        </span>
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-panel px-1.5 py-0.5">
            <button type="button" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(75, z - 10))} className="p-0.5 hover:text-fg"><Minus size={11} /></button>
            <span className="w-9 text-center tabular-nums text-[10px]">{zoom}%</span>
            <button type="button" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(120, z + 10))} className="p-0.5 hover:text-fg"><Plus size={11} /></button>
            <button type="button" aria-label="Reset zoom" onClick={() => setZoom(100)} className="ml-1 border-l border-border pl-1.5 text-[10px] hover:text-fg">Fit</button>
          </div>
          <button
            type="button"
            onClick={onToggleFullWidth}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-panel px-2.5 py-1 text-[11px] text-fg hover:bg-bubble"
          >
            {fullWidth ? <><Minimize2 size={11} /> Show Queue</> : <><Maximize2 size={11} /> Full width</>}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div
          style={{ transform: `scale(${zoom / 100})`, transformOrigin: 'top left' }}
          className="grid min-w-[740px] grid-cols-[1fr_28px_1.2fr_28px_1fr] items-stretch"
        >
          {/* INBOUND */}
          <div className="flex flex-col rounded-xl border border-border bg-panel/60 p-3">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted">Inbound</div>
            <div className="space-y-2">
              {card('trigger', 'Trigger', <Clock size={12} />, timeSummary, timeDesc)}
              <div className="flex justify-center text-muted"><ArrowDown size={13} /></div>
              {card('context', 'Context', <FolderKanban size={12} />, projectName || 'Select project', 'Instructions, brand notes & saved logo')}
            </div>
          </div>

          <div className="flex items-center justify-center text-muted">
            <ArrowRight size={16} />
          </div>

          {/* BUSINESS LOGIC FLOWCHART */}
          <div className="flex flex-col items-center rounded-xl border border-border bg-panel/40 p-3">
            <div className="mb-2 self-start text-[10px] font-semibold uppercase tracking-wide text-muted">Business Logic</div>
            <div className="w-full max-w-[270px]">
              {card('ai', 'AI Step', <Bot size={12} />, 'Generate Content', prompt.trim() || 'Click to write prompt…')}
            </div>
            <div className="py-1 text-muted"><ArrowDown size={13} /></div>
            <div className="w-full max-w-[270px]">
              {card(
                'image',
                includeImage ? 'Yes' : 'Skip',
                <ImagePlus size={12} />,
                'Include AI Visual?',
                includeImage ? 'Yes → Generate image via Cloudflare' : 'No → Text-only post',
                includeImage ? 'border-emerald-500/40' : 'border-border',
              )}
            </div>
            <div className="py-1 text-muted"><ArrowDown size={13} /></div>
            <div className="w-full max-w-[270px]">
              {card(
                'approval',
                requireApproval ? 'Gate' : 'Auto',
                <ShieldCheck size={12} />,
                'Approval Required?',
                requireApproval ? 'Yes → Pause in Queue for review' : 'No → Auto-proceed to Outbound',
                requireApproval ? 'border-amber-500/40' : 'border-emerald-500/40',
              )}
            </div>
          </div>

          <div className="flex items-center justify-center text-muted">
            <ArrowRight size={16} />
          </div>

          {/* OUTBOUND */}
          <div className="flex flex-col rounded-xl border border-border bg-panel/60 p-3">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted">Outbound</div>
            <div className="space-y-2">
              {card(
                'outbound',
                destination === 'facebook' ? 'Graph API' : 'Draft',
                <Share2 size={12} />,
                destination === 'facebook' ? (fbPageName || 'Facebook Page') : 'Save as Draft',
                destination === 'facebook' ? 'Publish post + visual to Facebook' : 'Store in execution history',
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
