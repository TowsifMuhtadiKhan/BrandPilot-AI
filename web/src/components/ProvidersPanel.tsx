import { Fragment, useEffect, useState } from 'react'
import { CheckCircle2, ExternalLink, FlaskConical, Loader2, RefreshCw, ShieldCheck, Sparkles, Unplug, XCircle } from 'lucide-react'
import { PROVIDERS, useProviders, type ProviderId, type ProviderMeta, type TestResult } from '@/ai/providers'
import { routeProvider } from '@/ai/router'
import { ProviderLogo } from './ProviderLogo'

const input = 'w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-muted'
const btn = 'inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg disabled:opacity-40'
const ghost = 'inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] hover:bg-bubble disabled:opacity-40'

function ProviderSetupForm({ meta, onDone }: { meta: ProviderMeta; onDone?: () => void }) {
  const { summaries, local, connect } = useProviders()
  const sum = summaries[meta.id]
  const [apiKey, setApiKey] = useState('')
  const [accountId, setAccountId] = useState('')
  const [endpoint, setEndpoint] = useState(
    sum?.endpoint ||
      (meta.id === 'ollama' ? local?.ollama.endpoint ?? 'http://127.0.0.1:11434' : meta.id === 'comfyui' ? local?.comfyui.endpoint ?? 'http://127.0.0.1:8188' : 'https://api.openai.com/v1'),
  )
  const [model, setModel] = useState(sum?.model || '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    const payload: Record<string, string> = {}
    if (meta.id === 'gemini' || meta.id === 'experiential') {
      payload.apiKey = apiKey
      if (model) payload.model = model
    } else if (meta.id === 'cloudflare') {
      payload.accountId = accountId
      payload.apiToken = apiKey
      if (model) payload.model = model
    } else if (meta.id === 'ollama' || meta.id === 'comfyui') {
      payload.endpoint = endpoint
      if (model) payload.model = model
    } else {
      payload.endpoint = endpoint
      payload.apiKey = apiKey
      payload.model = model || 'gpt-4o-mini'
    }
    const r = await connect(meta.id, payload)
    setBusy(false)
    if (!r.ok) return setErr(r.error ?? 'Connection failed')
    setApiKey('')
    onDone?.()
  }

  return (
    <form onSubmit={submit} className="space-y-2.5 rounded-xl border border-border bg-panel p-3 text-xs">
      <ol className="list-decimal space-y-1 pl-4 text-muted">
        {meta.setupSteps.map((s, i) => <li key={i}>{s}</li>)}
      </ol>
      {meta.setupUrl && (
        <a href={meta.setupUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium underline hover:opacity-80">
          Open {meta.name} setup <ExternalLink size={12} />
        </a>
      )}

      {meta.id === 'cloudflare' && (
        <input className={input} placeholder="Cloudflare Account ID" value={accountId} onChange={(e) => setAccountId(e.target.value)} required={!sum?.connected} />
      )}
      {(meta.id === 'ollama' || meta.id === 'comfyui' || meta.id === 'openai') && (
        <input className={input} placeholder="Endpoint URL" value={endpoint} onChange={(e) => setEndpoint(e.target.value)} />
      )}
      {(meta.id === 'gemini' || meta.id === 'experiential' || meta.id === 'cloudflare' || meta.id === 'openai') && (
        <input
          className={input}
          type="password"
          placeholder={meta.id === 'cloudflare' ? 'Workers AI API Token' : meta.id === 'experiential' ? 'Experiential Labs API Key (xpl_...)' : `${meta.name} API Key`}
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          required={!sum?.connected}
        />
      )}
      {sum?.models && sum.models.length > 0 && (
        <select className={input} value={model || sum.model} onChange={(e) => setModel(e.target.value)}>
          {sum.models.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      )}
      {err && <p className="text-red-400">{err}</p>}
      <button type="submit" disabled={busy} className={btn}>
        {busy && <Loader2 size={12} className="animate-spin" />}
        {sum?.connected ? 'Update & validate' : 'Connect & validate'}
      </button>
    </form>
  )
}

/** Inline conversational configuration card for missing providers (Gemini / Cloudflare / etc.). */
export function QuickConnectCard({ providerId, reason, onConnected }: { providerId: ProviderId; reason: string; onConnected: () => void }) {
  const meta = PROVIDERS.find((p) => p.id === providerId) ?? PROVIDERS[0]
  return (
    <div className="my-3 rounded-2xl border border-border bg-panel p-4">
      <div className="mb-1 flex items-center gap-2.5 text-sm font-semibold">
        <ProviderLogo id={meta.id} size={18} />
        <span>Connect {meta.name}</span>
        <span className="ml-auto rounded-full border border-border px-2 py-0.5 text-[10px] text-muted">{meta.freeTier}</span>
      </div>
      <p className="mb-2 text-xs text-muted">{reason}</p>
      <ProviderSetupForm meta={meta} onDone={onConnected} />
    </div>
  )
}

export function ProvidersPanel() {
  const { summaries, local, backendUp, freeOnly, preferredChat, setFreeOnly, setPreferredChat, refresh, detectLocal, test, disconnect } = useProviders()
  const [editing, setEditing] = useState<ProviderId | null>(null)
  const [testing, setTesting] = useState<ProviderId | null>(null)
  const [results, setResults] = useState<Partial<Record<ProviderId, TestResult & { error?: string }>>>({})

  useEffect(() => {
    void refresh()
    void detectLocal()
  }, [refresh, detectLocal])

  const runTest = async (id: ProviderId) => {
    setTesting(id)
    const res = await test(id)
    setResults((r) => ({ ...r, [id]: res }))
    setTesting(null)
  }

  const textRoute = routeProvider('chat')
  const imgRoute = routeProvider('image')

  return (
    <div className="space-y-3">
      {!backendUp && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
          Backend server is not reachable on <code>/api</code>. Start <code>node server/index.mjs</code> to store encrypted credentials and connect Gemini / Cloudflare Workers AI.
        </div>
      )}

      {/* Free-Only Mode banner */}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-bg p-3 text-xs">
        <div className="flex items-start gap-2.5">
          <ShieldCheck size={16} className="mt-0.5 shrink-0 text-emerald-400" />
          <div>
            <p className="font-medium">Free-Only Mode</p>
            <p className="text-muted">Prioritizes free-tier providers and blocks paid billing unless turned off.</p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={freeOnly}
          aria-label="Free-Only Mode"
          onClick={() => setFreeOnly(!freeOnly)}
          className={`relative h-5 w-9 shrink-0 rounded-full transition ${freeOnly ? 'bg-emerald-500' : 'bg-border'}`}
        >
          <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition ${freeOnly ? 'left-[18px]' : 'left-0.5'}`} />
        </button>
      </div>

      {/* Active routing summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-bg px-3 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1.5 text-muted">
            <Sparkles size={12} /> Chat:
            {textRoute ? (
              <span className="inline-flex items-center gap-1 font-medium text-fg">
                <ProviderLogo id={textRoute.provider} size={13} /> {textRoute.model}
              </span>
            ) : (
              'not set'
            )}
          </span>
          <span className="text-border">|</span>
          <span className="flex items-center gap-1.5 text-muted">
            Images:
            {imgRoute ? (
              <span className="inline-flex items-center gap-1 font-medium text-fg">
                <ProviderLogo id={imgRoute.provider} size={13} /> {imgRoute.model}
              </span>
            ) : (
              'not set'
            )}
          </span>
        </div>
        <button type="button" onClick={() => void detectLocal()} className="inline-flex items-center gap-1 text-muted hover:text-fg">
          <RefreshCw size={12} /> Detect local
        </button>
      </div>

      {/* Structured Provider Table */}
      <div className="overflow-x-auto rounded-xl border border-border bg-bg">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border bg-panel/70 text-[11px] uppercase tracking-wide text-muted">
              <th className="px-3 py-2.5 font-medium">Provider</th>
              <th className="px-3 py-2.5 font-medium">Fee / Tier</th>
              <th className="px-3 py-2.5 font-medium">Limits &amp; Usage</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
              <th className="px-3 py-2.5 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {PROVIDERS.map((meta) => {
              const sum = summaries[meta.id]
              const connected = !!sum?.connected
              const isOpen = editing === meta.id
              const res = results[meta.id]
              const localHint =
                meta.id === 'ollama' && local?.ollama.running
                  ? `${local.ollama.models.length} local models`
                  : meta.id === 'comfyui' && local?.comfyui.running
                    ? `${local.comfyui.checkpoints.length} checkpoints`
                    : null

              const usedCount = meta.limitUnit === 'tokens' ? (sum?.usage?.tokens ?? 0) : (sum?.usage?.todayRequests ?? 0)
              const totalCount = sum?.usage?.requests ?? 0
              const limit = meta.dailyLimit
              const pct = limit ? Math.min(100, Math.round((usedCount / limit) * 100)) : 0
              const remaining = limit ? Math.max(0, limit - usedCount) : null
              const unitLabel = meta.limitUnit === 'tokens' ? 'tokens' : 'today'

              return (
                <Fragment key={meta.id}>
                  <tr className="align-top hover:bg-panel/40">
                    <td className="px-3 py-3">
                      <div className="flex items-start gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-panel">
                          <ProviderLogo id={meta.id} size={17} />
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-fg">{meta.name}</div>
                          <div className="mt-0.5 text-[11px] text-muted">
                            {connected ? <span className="text-fg">{sum.model}</span> : meta.capabilities.join(' · ')}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-3 py-3 whitespace-nowrap">
                      <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] ${meta.isFree ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400' : 'border-border text-muted'}`}>
                        {meta.freeTier}
                      </span>
                    </td>

                    <td className="px-3 py-3">
                      <div className="text-[11px] text-muted">{meta.limitLabel}</div>
                      {connected && (
                        <div className="mt-1 space-y-1">
                          <div className="tabular-nums text-[11px] text-fg">
                            {limit !== null
                              ? `${usedCount.toLocaleString()} / ${limit.toLocaleString()} ${unitLabel} (${remaining?.toLocaleString()} left)`
                              : `${totalCount} total req`}
                          </div>
                          {limit !== null && (
                            <div className="h-1 w-28 overflow-hidden rounded-full bg-border">
                              <div
                                className={`h-full rounded-full ${pct > 85 ? 'bg-amber-400' : 'bg-emerald-500'}`}
                                style={{ width: `${Math.max(usedCount > 0 ? 3 : 0, pct)}%` }}
                              />
                            </div>
                          )}
                          {sum.usage?.last429At && Date.now() - sum.usage.last429At < 3600_000 && (
                            <div className="text-[10px] text-amber-400">429 rate limit hit recently</div>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="px-3 py-3 whitespace-nowrap">
                      {connected ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Connected
                        </span>
                      ) : localHint ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-400">
                          {localHint}
                        </span>
                      ) : (
                        <span className="text-[11px] text-muted">Not connected</span>
                      )}
                    </td>

                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex flex-nowrap items-center justify-end gap-1.5">
                        {connected && meta.capabilities.includes('chat') && (
                          <button
                            type="button"
                            onClick={() => setPreferredChat(meta.id, sum?.model ?? null)}
                            className={`rounded-md border px-2 py-1 text-[11px] ${
                              (preferredChat ?? textRoute?.provider) === meta.id
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400 font-medium'
                                : 'border-border text-muted hover:bg-bubble hover:text-fg'
                            }`}
                          >
                            {(preferredChat ?? textRoute?.provider) === meta.id ? 'Active' : 'Use'}
                          </button>
                        )}
                        <button type="button" className={ghost} onClick={() => setEditing(isOpen ? null : meta.id)}>
                          {isOpen ? 'Close' : connected ? 'Update' : 'Connect'}
                        </button>
                        {connected && (
                          <>
                            <button type="button" className={ghost} disabled={testing === meta.id} onClick={() => void runTest(meta.id)}>
                              {testing === meta.id ? <Loader2 size={11} className="animate-spin" /> : <FlaskConical size={11} />} Test
                            </button>
                            <button
                              type="button"
                              className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-red-400 hover:border-red-500/40 hover:bg-red-500/10"
                              onClick={() => void disconnect(meta.id)}
                            >
                              <Unplug size={11} /> Disconnect
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>

                  {(isOpen || res) && (
                    <tr>
                      <td colSpan={5} className="bg-panel/40 px-3 py-3">
                        {isOpen && <ProviderSetupForm meta={meta} onDone={() => setEditing(null)} />}
                        {res && (
                          <div className={`${isOpen ? 'mt-2' : ''} space-y-1 rounded-lg border border-border bg-bg p-2.5 text-xs`}>
                            {res.error && <p className="text-red-400">{res.error}</p>}
                            {Object.entries(res.checks ?? {}).map(([k, v]) =>
                              typeof v === 'number' ? (
                                <p key={k} className="text-muted">Total latency: {v} ms</p>
                              ) : (
                                <p key={k} className="flex items-center gap-1.5">
                                  {v.ok ? <CheckCircle2 size={12} className="text-emerald-400" /> : <XCircle size={12} className="text-red-400" />}
                                  <span className="capitalize">{k.replace(/([A-Z])/g, ' $1')}:</span> <span className="text-muted">{v.detail}</span>
                                </p>
                              ),
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
