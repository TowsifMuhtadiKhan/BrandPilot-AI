import { useEffect, useState } from 'react'
import { ExternalLink, Loader2, Share2, Unplug } from 'lucide-react'
import { useApp } from '@/store/useApp'
import { useAuth } from '@/store/useAuth'

const input = 'w-full rounded-lg border border-border bg-bg px-3 py-2 text-xs outline-none focus:border-muted'

export interface FbConnection {
  connected: boolean
  pageId?: string
  pageName?: string
  category?: string
}

export function FacebookConnectCard() {
  const toast = useApp((s) => s.toast)
  const uid = useAuth((s) => s.user?.id ?? 'guest')
  const [fb, setFb] = useState<FbConnection>({ connected: false })
  const [pageId, setPageId] = useState('')
  const [accessToken, setAccessToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const refresh = async () => {
    const r = await fetch('/api/social/facebook', { headers: { 'X-User-Id': uid } }).catch(() => null)
    if (r?.ok) setFb((await r.json()) as FbConnection)
  }

  useEffect(() => {
    void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid])

  const connect = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr('')
    const r = await fetch('/api/social/facebook/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': uid },
      body: JSON.stringify({ pageId, accessToken }),
    })
    const j = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) return setErr(j.error ?? 'Failed to connect Facebook Page')
    setFb({ connected: true, pageId: j.pageId, pageName: j.pageName, category: j.category })
    setPageId('')
    setAccessToken('')
    toast(`Connected Facebook Page: ${j.pageName}`, 'ok')
  }

  const disconnect = async () => {
    await fetch('/api/social/facebook/disconnect', { method: 'POST', headers: { 'X-User-Id': uid } })
    setFb({ connected: false })
    toast('Disconnected Facebook Page', 'info')
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-bg p-4 text-xs">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-panel text-[#1877F2]">
          <Share2 size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">Facebook Page (Meta Graph API)</span>
            {fb.connected ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Connected: {fb.pageName}
              </span>
            ) : (
              <span className="rounded-full border border-border px-2 py-0.5 text-[10px] text-muted">Not connected</span>
            )}
          </div>
          <p className="mt-0.5 text-muted">
            {fb.connected
              ? `Page ID: ${fb.pageId}${fb.category ? ` · ${fb.category}` : ''}`
              : 'Connect a Facebook Page to publish scheduled or approved posts from Automations.'}
          </p>
        </div>
        {fb.connected && (
          <button type="button" onClick={() => void disconnect()} className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-red-400 hover:border-red-500/40 hover:bg-red-500/10">
            <Unplug size={12} /> Disconnect
          </button>
        )}
      </div>

      <form onSubmit={connect} autoComplete="off" className="space-y-2.5 rounded-xl border border-border bg-panel p-3">
        <ol className="list-decimal space-y-1 pl-4 text-muted">
          <li>Open Meta Graph API Explorer or your Meta App dashboard.</li>
          <li>Select your Facebook Page and generate a Page Access Token with <code>pages_manage_posts</code> and <code>pages_read_engagement</code>.</li>
          <li>Enter your numeric Page ID and Token below — BrandPilot verifies them against Meta Graph API v21.0 and stores the token encrypted on the backend.</li>
        </ol>
        <a href="https://developers.facebook.com/tools/explorer/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium underline">
          Open Meta Graph API Explorer <ExternalLink size={11} />
        </a>
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            required
            name="fb-page-id"
            autoComplete="off"
            className={input}
            placeholder="Facebook Page ID (e.g. 1029384756)"
            value={pageId}
            onChange={(e) => setPageId(e.target.value)}
          />
          <input
            required
            name="fb-page-token"
            autoComplete="new-password"
            type="password"
            className={input}
            placeholder="Page Access Token"
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
          />
        </div>
        {err && <p className="text-red-400">{err}</p>}
        <button disabled={busy} type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 font-medium text-accent-fg disabled:opacity-40">
          {busy && <Loader2 size={12} className="animate-spin" />}
          {fb.connected ? 'Update Page connection' : 'Verify & connect Page'}
        </button>
      </form>
    </div>
  )
}
