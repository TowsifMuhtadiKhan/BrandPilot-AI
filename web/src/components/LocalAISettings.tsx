import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle, CheckCircle2, Cpu, Download, HardDrive, Loader2, MemoryStick,
  Play, RefreshCw, Server, ShieldCheck, Square, Terminal, Volume2, XCircle,
} from 'lucide-react'
import { useAuth } from '@/store/useAuth'
import { useProviders } from '@/ai/providers'

interface HardwareReport {
  os: { platform: string; release: string; arch: string; hostname: string }
  cpu: { model: string; cores: number; utilizationPct: number }
  ram: { totalGb: number; freeGb: number; usedGb: number }
  gpu: {
    vendor: string
    model: string
    vramGb: number
    vramUsedGb: number | null
    utilizationPct: number | null
    driverVersion: string
    cudaSupported: boolean
    directmlSupported: boolean
  }
  disk: { totalGb: number; freeGb: number; usedGb: number }
  engines: {
    ollama: { installed: boolean; running: boolean; endpoint: string; models: string[]; activeModels: string[] }
    comfyui: { installed: boolean; running: boolean; endpoint: string; checkpoints: string[] }
    whisper: { installed: boolean; method: string | null }
    python: { installed: boolean; version: string | null }
  }
  recommendations: {
    executionMode: string
    textModel: string
    visionModel: string
    imageModel: string
    imageEditModel: string
    voiceModel: string
    imageReason: string
    cpuFallbackWarning: string | null
  }
}

interface LocalConfig {
  AI_MODE: string
  ALLOW_PAID_PROVIDERS: boolean
  CLOUD_FALLBACK: boolean
  LOCAL_STORAGE: boolean
  OLLAMA_ENDPOINT: string
  COMFYUI_ENDPOINT: string
  DEFAULT_RESOLUTION: string
  DEFAULT_STEPS: number
  GENERATION_TIMEOUT_MS: number
  STORAGE_LIMIT_MB: number
  ALLOW_LAN_ACCESS: boolean
}

const card = 'rounded-xl border border-border bg-bg p-3.5'
const btn = 'inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg disabled:opacity-40'
const ghost = 'inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-bubble disabled:opacity-40'

export function LocalAISettings() {
  const uid = useAuth((s) => s.user?.id ?? 'guest')
  const [hw, setHw] = useState<HardwareReport | null>(null)
  const [cfg, setCfg] = useState<LocalConfig | null>(null)
  const [storageBytes, setStorageBytes] = useState(0)
  const [jobs, setJobs] = useState<Array<{ id: string; status: string; stageLabel: string; progress: number; model?: string; createdAt: number; finishedAt?: number }>>([])
  const [loading, setLoading] = useState(true)
  const [pullModel, setPullModel] = useState('qwen3:4b')
  const [pullStatus, setPullStatus] = useState<{ active: boolean; text: string; pct: number | null }>({ active: false, text: '', pct: null })
  const [svcMsg, setSvcMsg] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const [hRes, cRes, jRes] = await Promise.all([
        fetch('/api/local/hardware'),
        fetch('/api/local/config'),
        fetch('/api/jobs', { headers: { 'X-User-Id': uid } }),
      ])
      if (hRes.ok) {
        const h = await hRes.json()
        setHw(h)
        if (h?.recommendations?.textModel) setPullModel(h.recommendations.textModel)
      }
      if (cRes.ok) {
        const c = await cRes.json()
        setCfg(c.config)
        setStorageBytes(c.storageBytes ?? 0)
      }
      if (jRes.ok) {
        const j = await jRes.json()
        setJobs(j.jobs ?? [])
      }
      void useProviders.getState().refresh()
    } finally {
      setLoading(false)
    }
  }, [uid])

  useEffect(() => { void refresh() }, [refresh])

  const serviceAction = async (svc: 'ollama' | 'comfyui', action: 'start' | 'stop' | 'test') => {
    setSvcMsg(null)
    const r = await fetch(`/api/local/services/${svc}/${action}`, { method: 'POST' })
    const j = await r.json().catch(() => ({}))
    setSvcMsg(j.ok ? `${svc} ${action}: OK${j.message ? ` (${j.message})` : ''}` : `${svc} ${action}: ${j.error ?? 'Failed'}`)
    setTimeout(() => void refresh(), 700)
  }

  const startPull = async () => {
    if (!pullModel.trim()) return
    setPullStatus({ active: true, text: `Pulling ${pullModel}…`, pct: 0 })
    try {
      const r = await fetch('/api/local/ollama/pull', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: pullModel.trim() }),
      })
      if (!r.body) throw new Error('No response stream')
      const reader = r.body.getReader()
      const dec = new TextDecoder()
      let buf = ''
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buf += dec.decode(value, { stream: true })
        const lines = buf.split('\n')
        buf = lines.pop() ?? ''
        for (const line of lines) {
          if (!line.startsWith('data:')) continue
          const d = JSON.parse(line.slice(5).trim())
          if (d.error) throw new Error(d.error)
          setPullStatus({ active: d.status !== 'completed', text: d.status, pct: d.pct ?? null })
        }
      }
      setPullStatus({ active: false, text: `Installed ${pullModel}`, pct: 100 })
      void refresh()
    } catch (e) {
      setPullStatus({ active: false, text: String((e as Error).message ?? e), pct: null })
    }
  }

  const updateCfg = async (patch: Partial<LocalConfig>) => {
    const r = await fetch('/api/local/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
    if (r.ok) {
      const j = await r.json()
      setCfg(j.config)
    }
  }

  if (loading && !hw) {
    return (
      <div className="flex items-center gap-2 py-8 text-xs text-muted">
        <Loader2 size={14} className="animate-spin" /> Inspecting Windows hardware and local AI services…
      </div>
    )
  }

  return (
    <div className="space-y-4 text-xs">
      {/* Header & Cost Enforcement Banner */}
      <div className={card}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck size={16} className="text-emerald-400" />
            <div>
              <p className="text-sm font-semibold">Local-First Mode Active</p>
              <p className="text-[11px] text-muted">
                AI_MODE={cfg?.AI_MODE ?? 'LOCAL_ONLY'} · ALLOW_PAID_PROVIDERS={String(cfg?.ALLOW_PAID_PROVIDERS ?? false)} · CLOUD_FALLBACK={String(cfg?.CLOUD_FALLBACK ?? false)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <select
              aria-label="AI Mode"
              className="rounded-lg border border-border bg-panel px-2 py-1 text-[11px] text-fg"
              value={cfg?.AI_MODE ?? 'LOCAL_ONLY'}
              onChange={(e) => {
                const mode = e.target.value
                void updateCfg({ AI_MODE: mode, CLOUD_FALLBACK: mode !== 'LOCAL_ONLY' })
              }}
            >
              <option value="LOCAL_ONLY">LOCAL_ONLY</option>
              <option value="HYBRID_KEYS">HYBRID (Local + API Keys)</option>
            </select>
            <button onClick={() => void refresh()} className={ghost} disabled={loading}>
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Hardware Telemetry */}
      {hw && (
        <div className={card}>
          <div className="mb-2.5 flex items-center justify-between">
            <span className="font-semibold">PC Hardware &amp; Recommendations</span>
            <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted">{hw.recommendations.executionMode}</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-lg border border-border bg-panel p-2.5">
              <div className="flex items-center gap-1.5 text-muted"><Cpu size={12} /> CPU ({hw.cpu.cores} cores)</div>
              <p className="mt-1 truncate font-medium">{hw.cpu.model}</p>
              <p className="text-[11px] text-muted">Utilization: {hw.cpu.utilizationPct}%</p>
            </div>
            <div className="rounded-lg border border-border bg-panel p-2.5">
              <div className="flex items-center gap-1.5 text-muted"><MemoryStick size={12} /> System RAM</div>
              <p className="mt-1 font-medium">{hw.ram.usedGb} / {hw.ram.totalGb} GB</p>
              <p className="text-[11px] text-muted">{hw.ram.freeGb} GB free</p>
            </div>
            <div className="rounded-lg border border-border bg-panel p-2.5">
              <div className="flex items-center gap-1.5 text-muted"><Server size={12} /> GPU</div>
              <p className="mt-1 truncate font-medium">{hw.gpu.model}</p>
              <p className="text-[11px] text-muted">{hw.gpu.vramGb} GB VRAM · {hw.gpu.vendor}</p>
            </div>
            <div className="rounded-lg border border-border bg-panel p-2.5">
              <div className="flex items-center gap-1.5 text-muted"><HardDrive size={12} /> Disk &amp; Assets</div>
              <p className="mt-1 font-medium">{hw.disk.freeGb} GB free</p>
              <p className="text-[11px] text-muted">Local assets: {(storageBytes / (1024 * 1024)).toFixed(1)} MB</p>
            </div>
          </div>

          <div className="mt-3 rounded-lg border border-border bg-panel p-2.5 space-y-1">
            <p className="font-medium">Hardware-Matched Models</p>
            <p className="text-[11px] text-muted">
              Text: <span className="text-fg">{hw.recommendations.textModel}</span> · Vision: <span className="text-fg">{hw.recommendations.visionModel}</span> · Image: <span className="text-fg">{hw.recommendations.imageModel}</span> · Voice: <span className="text-fg">{hw.recommendations.voiceModel}</span>
            </p>
            <p className="text-[11px] text-muted">{hw.recommendations.imageReason}</p>
            {hw.recommendations.cpuFallbackWarning && (
              <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-amber-400">
                <AlertTriangle size={13} className="mt-0.5 shrink-0" />
                <span>{hw.recommendations.cpuFallbackWarning}</span>
              </p>
            )}
          </div>
        </div>
      )}

      {/* Local Services Control */}
      {hw && (
        <div className={card}>
          <p className="mb-2.5 font-semibold">Local AI Engines</p>
          <div className="space-y-2.5">
            {/* Ollama */}
            <div className="rounded-lg border border-border bg-panel p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {hw.engines.ollama.running ? <CheckCircle2 size={14} className="text-emerald-400" /> : <XCircle size={14} className="text-red-400" />}
                  <div>
                    <p className="font-medium">Ollama (Text &amp; Qwen3-VL Vision)</p>
                    <p className="text-[11px] text-muted">{hw.engines.ollama.endpoint} · {hw.engines.ollama.models.length} models installed</p>
                  </div>
                </div>
                <div className="flex gap-1">
                  <button className={ghost} onClick={() => void serviceAction('ollama', 'start')}><Play size={11} /> Start</button>
                  <button className={ghost} onClick={() => void serviceAction('ollama', 'stop')}><Square size={11} /> Stop</button>
                  <button className={ghost} onClick={() => void serviceAction('ollama', 'test')}>Test</button>
                </div>
              </div>
              {hw.engines.ollama.models.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {hw.engines.ollama.models.map((m) => (
                    <span key={m} className="rounded border border-border bg-bg px-1.5 py-0.5 text-[10px]">{m}</span>
                  ))}
                </div>
              )}
              <div className="mt-2.5 flex gap-1.5">
                <select className="flex-1 rounded-lg border border-border bg-bg px-2 py-1 text-xs" value={pullModel} onChange={(e) => setPullModel(e.target.value)}>
                  <option value="qwen3:4b">qwen3:4b (Text · ~2.5GB)</option>
                  <option value="qwen3:8b">qwen3:8b (Stronger Text · ~5GB)</option>
                  <option value="qwen3-vl:4b">qwen3-vl:4b (Vision QC · ~3GB)</option>
                </select>
                <button className={btn} disabled={pullStatus.active || !hw.engines.ollama.running} onClick={() => void startPull()}>
                  {pullStatus.active ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />} Pull
                </button>
              </div>
              {pullStatus.text && (
                <div className="mt-2">
                  <p className="text-[11px] text-muted">{pullStatus.text}{pullStatus.pct !== null ? ` (${pullStatus.pct}%)` : ''}</p>
                  {pullStatus.pct !== null && (
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-border">
                      <div className="h-full bg-emerald-400 transition-all" style={{ width: `${pullStatus.pct}%` }} />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ComfyUI */}
            <div className="rounded-lg border border-border bg-panel p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {hw.engines.comfyui.running ? <CheckCircle2 size={14} className="text-emerald-400" /> : <XCircle size={14} className="text-red-400" />}
                  <div>
                    <p className="font-medium">ComfyUI (Local Image Generation)</p>
                    <p className="text-[11px] text-muted">{hw.engines.comfyui.endpoint} · {hw.engines.comfyui.checkpoints.length} checkpoints</p>
                  </div>
                </div>
                <button className={ghost} onClick={() => void serviceAction('comfyui', 'test')}>Test</button>
              </div>
            </div>

            {/* Whisper */}
            <div className="rounded-lg border border-border bg-panel p-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Volume2 size={14} className={hw.engines.whisper.installed ? 'text-emerald-400' : 'text-muted'} />
                <div>
                  <p className="font-medium">Local Whisper Voice</p>
                  <p className="text-[11px] text-muted">{hw.engines.whisper.installed ? `Installed (${hw.engines.whisper.method})` : 'Not installed — browser speech fallback active'}</p>
                </div>
              </div>
            </div>
          </div>

          {svcMsg && <p className="mt-2 text-[11px] text-muted">{svcMsg}</p>}

          <div className="mt-3 flex flex-wrap gap-2">
            <a href="/api/local/setup-script" download="brandpilot-local-setup.ps1" className={btn}>
              <Terminal size={12} /> Download Windows Setup Script (.ps1)
            </a>
          </div>
        </div>
      )}

      {/* Inference & Storage Controls */}
      {cfg && (
        <div className={card}>
          <p className="mb-2.5 font-semibold">Resource &amp; Queue Settings</p>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="text-[11px] text-muted">Default Steps</span>
              <input
                type="number"
                min={4}
                max={60}
                className="w-full rounded-lg border border-border bg-panel px-2 py-1 text-xs"
                value={cfg.DEFAULT_STEPS}
                onChange={(e) => void updateCfg({ DEFAULT_STEPS: Number(e.target.value) })}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-muted">Storage Limit (MB)</span>
              <input
                type="number"
                min={512}
                max={102400}
                className="w-full rounded-lg border border-border bg-panel px-2 py-1 text-xs"
                value={cfg.STORAGE_LIMIT_MB}
                onChange={(e) => void updateCfg({ STORAGE_LIMIT_MB: Number(e.target.value) })}
              />
            </label>
          </div>
          <label className="mt-3 flex items-center gap-2 text-[11px]">
            <input
              type="checkbox"
              checked={cfg.ALLOW_LAN_ACCESS}
              onChange={(e) => void updateCfg({ ALLOW_LAN_ACCESS: e.target.checked })}
            />
            Allow secure LAN binding (restart backend to apply; raw inference ports remain localhost-only)
          </label>
        </div>
      )}

      {/* Generation Queue History */}
      <div className={card}>
        <p className="mb-2 font-semibold">Generation Queue ({jobs.length})</p>
        {jobs.length === 0 ? (
          <p className="text-[11px] text-muted">No local generation jobs queued yet.</p>
        ) : (
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {jobs.slice(0, 10).map((j) => (
              <div key={j.id} className="flex items-center justify-between rounded-lg border border-border bg-panel px-2.5 py-1.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{j.stageLabel || j.status}</p>
                  <p className="text-[10px] text-muted">{j.status} · {j.progress}%{j.model ? ` · ${j.model}` : ''}</p>
                </div>
                <span className="ml-2 text-[10px] text-muted">{new Date(j.createdAt).toLocaleTimeString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
