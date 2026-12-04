import { useEffect, useState } from 'react'
import { LogOut, Shield, UserRound, X } from 'lucide-react'
import { useApp } from '@/store/useApp'
import { useAuth } from '@/store/useAuth'
import { authConfigured } from '@/lib/supabase'
import { askConfirm } from '@/lib/dialog'
import { ProvidersPanel } from './ProvidersPanel'
import { FacebookConnectCard } from './FacebookConnectCard'
import { VoiceTextarea } from './VoiceTextarea'

const input = 'w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent'
const label = 'mb-1 mt-3 block text-xs font-medium text-muted'

interface BrandProfileData {
  companyName: string
  primaryColor: string
  secondaryColor: string
  typography: string
  targetAudience: string
  industry: string
  tone: string
  prohibitedElements: string
}

function ProjectPanel({ id }: { id: string }) {
  const { projects, updateProject, deleteProject, toast } = useApp()
  const uid = useAuth((s) => s.user?.id ?? 'guest')
  const p = projects.find((x) => x.id === id)
  const [brand, setBrand] = useState<BrandProfileData>({
    companyName: p?.name ?? '',
    primaryColor: '#84cc16',
    secondaryColor: '#18181b',
    typography: 'Inter / Noto Sans Bengali',
    targetAudience: '',
    industry: p?.category ?? '',
    tone: 'Modern, confident, clean',
    prohibitedElements: 'watermarks, cluttered backgrounds',
  })
  const [savingBrand, setSavingBrand] = useState(false)

  useEffect(() => {
    if (!id) return
    fetch(`/api/brand-profiles/${encodeURIComponent(id)}`, { headers: { 'X-User-Id': uid } })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.profile) setBrand((prev) => ({ ...prev, ...j.profile }))
      })
      .catch(() => {})
  }, [id, uid])

  if (!p) return null
  const saveBrand = async () => {
    setSavingBrand(true)
    try {
      const r = await fetch(`/api/brand-profiles/${encodeURIComponent(id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-User-Id': uid },
        body: JSON.stringify(brand),
      })
      if (r.ok) toast('Brand profile saved locally', 'ok')
    } finally {
      setSavingBrand(false)
    }
  }

  const field = (k: 'name' | 'description' | 'category' | 'objectives' | 'language', title: string, rows = 0) => (
    <>
      <label className={label}>{title}</label>
      {rows ? (
        <VoiceTextarea className={input} rows={rows} value={p[k]} onChange={(v) => updateProject(p.id, { [k]: v })} />
      ) : (
        <input className={input} value={p[k]} onChange={(e) => updateProject(p.id, { [k]: e.target.value })} />
      )}
    </>
  )
  return (
    <>
      {field('name', 'Project name')}
      {field('description', 'Description', 3)}
      {field('category', 'Business category')}
      {field('objectives', 'Objectives', 3)}
      {field('language', 'Preferred language')}

      <div className="mt-5 rounded-xl border border-border bg-bg p-3">
        <p className="text-xs font-semibold">Brand Intelligence (Local SQLite)</p>
        <label className={label}>Company Name</label>
        <input className={input} value={brand.companyName} onChange={(e) => setBrand({ ...brand, companyName: e.target.value })} />
        <div className="mt-2 grid grid-cols-2 gap-2">
          <div>
            <label className={label}>Primary Color</label>
            <input type="color" className="h-9 w-full rounded-lg border border-border bg-bg p-1" value={brand.primaryColor} onChange={(e) => setBrand({ ...brand, primaryColor: e.target.value })} />
          </div>
          <div>
            <label className={label}>Industry</label>
            <input className={input} value={brand.industry} onChange={(e) => setBrand({ ...brand, industry: e.target.value })} />
          </div>
        </div>
        <label className={label}>Target Audience</label>
        <input className={input} value={brand.targetAudience} onChange={(e) => setBrand({ ...brand, targetAudience: e.target.value })} />
        <label className={label}>Communication Tone</label>
        <input className={input} value={brand.tone} onChange={(e) => setBrand({ ...brand, tone: e.target.value })} />
        <label className={label}>Prohibited Elements</label>
        <input className={input} value={brand.prohibitedElements} onChange={(e) => setBrand({ ...brand, prohibitedElements: e.target.value })} />
        <button onClick={() => void saveBrand()} disabled={savingBrand} className="mt-3 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg">
          {savingBrand ? 'Saving…' : 'Save Brand Profile'}
        </button>
      </div>

      <button className="mt-4 text-sm text-red-500" onClick={async () => { if (await askConfirm(`Delete project "${p.name}" and all its threads?`)) deleteProject(p.id) }}>Delete project</button>
    </>
  )
}

function SettingsPanel() {
  const { theme, setTheme, prefs, setPrefs, projects, threads, settingsTab: tab, setSettingsTab: setTab } = useApp()
  const { user, signOut } = useAuth()

  return (
    <>
      <div className="mb-4 flex border-b border-border text-xs">
        {([
          ['general', 'Appearance & Custom'],
          ['providers', 'AI Providers'],
          ['social', 'Social Connections'],
        ] as const).map(([k, l]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`-mb-px border-b-2 px-3 py-2 transition ${
              tab === k
                ? 'border-accent font-medium text-fg'
                : 'border-transparent text-muted hover:text-fg'
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === 'providers' ? (
        <ProvidersPanel />
      ) : tab === 'social' ? (
        <FacebookConnectCard />
      ) : (
        <div className="space-y-5 text-sm">
          {/* User details */}
          <section className="rounded-xl border border-border bg-bg p-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-bubble text-sm font-semibold">
                {user?.email ? user.email[0].toUpperCase() : <UserRound size={16} />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{user?.email ?? 'Not signed in'}</p>
                <p className="text-xs text-muted">
                  {authConfigured ? 'Supabase Cloud Account' : 'Local Browser Account'} · {projects.length} project{projects.length === 1 ? '' : 's'} · {threads.length} chat{threads.length === 1 ? '' : 's'}
                </p>
              </div>
              {user && (
                <button
                  onClick={() => void signOut()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-bubble"
                >
                  <LogOut size={13} /> Sign out
                </button>
              )}
            </div>
          </section>

          {/* Theme */}
          <section>
            <label className="mb-2 block text-xs font-medium text-muted">Appearance</label>
            <div className="flex gap-2">
              {(['light', 'dark'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTheme(t)}
                  className={`rounded-lg border px-3.5 py-1.5 text-sm capitalize ${theme === t ? 'border-accent bg-bubble font-medium' : 'border-border text-muted hover:text-fg'}`}
                >
                  {t}
                </button>
              ))}
            </div>
          </section>

          {/* Voice & Reading */}
          <section className="space-y-2.5">
            <label className="block text-xs font-medium text-muted">Voice &amp; Reading Preferences</label>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="text-muted">Voice language:</span>
              <div className="inline-flex overflow-hidden rounded-lg border border-border">
                {([['en-US', 'English'], ['bn-BD', 'বাংলা (Bangla)']] as const).map(([l, name]) => (
                  <button
                    key={l}
                    onClick={() => setPrefs({ voiceLang: l })}
                    className={`px-3 py-1 ${prefs.voiceLang === l ? 'bg-bubble font-medium text-fg' : 'text-muted'}`}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={prefs.autoRead} onChange={(e) => setPrefs({ autoRead: e.target.checked })} />
              Automatically read AI replies aloud
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={prefs.handsFree} onChange={(e) => setPrefs({ handsFree: e.target.checked })} />
              Hands-free voice conversation mode
            </label>
          </section>

          {/* Security & Vault info */}
          <section className="flex items-start gap-2.5 rounded-xl border border-border bg-bg p-3 text-xs text-muted">
            <Shield size={15} className="mt-0.5 shrink-0 text-emerald-400" />
            <div>
              <p className="font-medium text-fg">Per-User Credential Isolation</p>
              <p className="mt-0.5">
                AI provider keys are encrypted on the backend (AES-256-GCM) per user ID and are never exposed in chat or frontend code. Configure providers in the <b>AI Providers</b> tab.
              </p>
            </div>
          </section>
        </div>
      )}
    </>
  )
}

export function RightPanel() {
  const { panel, setPanel, threads, activeThreadId } = useApp()
  const projectId = threads.find((t) => t.id === activeThreadId)?.projectId

  useEffect(() => {
    if (!panel) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPanel(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [panel, setPanel])

  if (!panel || (panel === 'project' && !projectId)) return null
  const title = panel === 'project' ? 'Project settings' : 'Settings'
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && setPanel(null)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`max-h-[85vh] w-full ${panel === 'settings' ? 'max-w-5xl' : 'max-w-xl'} overflow-y-auto rounded-2xl border border-border bg-panel p-5 shadow-2xl`}
      >
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-base font-semibold">{title}</h2>
          <button aria-label="Close" onClick={() => setPanel(null)} className="rounded-lg p-1 text-muted hover:text-fg">
            <X size={18} />
          </button>
        </div>
        {panel === 'project' && projectId ? <ProjectPanel id={projectId} /> : <SettingsPanel />}
      </div>
    </div>
  )
}

