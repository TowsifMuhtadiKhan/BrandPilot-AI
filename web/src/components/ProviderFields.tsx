import { useState } from 'react'
import { CLIENT_ID, startChatGPTConnect, useChatGPT } from '@/ai/chatgptAuth'
import type { ProviderConfig } from '@/ai/provider'

const input = 'w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent'

export function ProviderFields({ cfg, onChange }: { cfg: ProviderConfig; onChange: (next: ProviderConfig) => void }) {
  const c = useChatGPT()
  const [err, setErr] = useState('')
  const mode = cfg.authMode ?? 'apikey'

  const connect = () => {
    setErr('')
    startChatGPTConnect().catch((e) => setErr((e as Error).message))
  }

  const statusText =
    c.status === 'connected'
      ? `Connected${c.email ? ` as ${c.email}` : ''}`
      : c.status === 'expired'
        ? 'Connection expired'
        : 'Not connected'

  return (
    <div className="grid gap-2">
      <div className="flex gap-2">
        {([['apikey', 'API key'], ['chatgpt', 'ChatGPT account']] as const).map(([m, label]) => (
          <button
            key={m}
            type="button"
            onClick={() => onChange({ ...cfg, authMode: m })}
            className={`rounded-lg border px-3 py-1.5 text-sm ${mode === m ? 'border-accent bg-accent/10 text-fg' : 'border-border text-muted hover:text-fg'}`}
          >
            {label}
          </button>
        ))}
      </div>

      <input className={input} placeholder="Base URL" value={cfg.baseUrl} onChange={(e) => onChange({ ...cfg, baseUrl: e.target.value })} />
      <input className={input} placeholder="Model" value={cfg.model} onChange={(e) => onChange({ ...cfg, model: e.target.value })} />

      {mode === 'chatgpt' ? (
        <div className="rounded-xl border border-border bg-bg p-3 text-xs">
          <p className="flex items-center gap-2 text-sm">
            <span className={`h-2 w-2 rounded-full ${c.status === 'connected' ? 'bg-green-500' : c.status === 'expired' ? 'bg-amber-500' : 'bg-border'}`} />
            {statusText}
          </p>
          {c.status === 'connected' && (
            <p className="mt-1 text-muted">
              Scopes: {c.scopes}
              {c.expiresAt ? ` · renews ${new Date(c.expiresAt).toLocaleTimeString()}` : ''}
            </p>
          )}
          {(c.error || err) && <p className="mt-1 text-red-500">{c.error || err}</p>}
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              disabled={!CLIENT_ID}
              onClick={connect}
              className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg disabled:opacity-40"
            >
              {c.status === 'disconnected' ? 'Connect ChatGPT' : 'Reconnect'}
            </button>
            {c.status !== 'disconnected' && (
              <button type="button" onClick={c.disconnect} className="rounded-lg border border-border px-3 py-1.5 text-xs">
                Disconnect
              </button>
            )}
          </div>
          {!CLIENT_ID && (
            <p className="mt-2 text-muted">
              ChatGPT OAuth requires an OpenAI-registered client ID (<code>VITE_OPENAI_OAUTH_CLIENT_ID</code> in <code>web/.env</code>). Without it, use <b>API key</b> (OpenAI, OpenRouter, or local Ollama at <code>http://localhost:11434/v1</code>).
            </p>
          )}
        </div>
      ) : (
        <input
          className={input}
          type="password"
          placeholder="API key (optional for local Ollama)"
          value={cfg.apiKey}
          onChange={(e) => onChange({ ...cfg, apiKey: e.target.value })}
        />
      )}
    </div>
  )
}
