import { create } from 'zustand'
import { useAuth } from '@/store/useAuth'

export type ProviderId = 'gemini' | 'experiential' | 'cloudflare' | 'ollama' | 'comfyui' | 'openai'
export type Capability = 'chat' | 'reasoning' | 'content' | 'image' | 'local' | 'streaming'

export interface ProviderMeta {
  id: ProviderId
  name: string
  tagline: string
  freeTier: string
  /** Published daily free-tier reference limit for BrandPilot's usage meter (null = unlimited local / pay-as-you-go). */
  dailyLimit: number | null
  limitUnit?: 'req' | 'tokens' | 'img'
  limitLabel: string
  isFree: boolean
  capabilities: Capability[]
  setupUrl?: string
  setupSteps: string[]
}

export const PROVIDERS: ProviderMeta[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    tagline: 'Primary free-tier text, strategy & marketing content',
    freeTier: 'Free tier',
    dailyLimit: 1500,
    limitLabel: '15 req/min · ~1,500 req/day (free tier)',
    isFree: true,
    capabilities: ['chat', 'reasoning', 'content', 'streaming'],
    setupUrl: 'https://aistudio.google.com/apikey',
    setupSteps: [
      'Open Google AI Studio and sign in with your Google account.',
      'Click "Create API key" (free tier requires no billing card).',
      'Paste the key below — BrandPilot will validate it and auto-select a free-tier Flash model.',
    ],
  },
  {
    id: 'experiential',
    name: 'Experiential Labs',
    tagline: 'Multi-model gateway: DeepSeek, Claude Haiku, Gemini & GPT-6 Luna',
    freeTier: '1M Free Tokens',
    dailyLimit: 1000000,
    limitUnit: 'tokens',
    limitLabel: '1,000,000 promotional tokens (DeepSeek, Gemini, Claude, GPT)',
    isFree: true,
    capabilities: ['chat', 'reasoning', 'content', 'streaming'],
    setupUrl: 'https://platform.experientiallabs.ai/usage',
    setupSteps: [
      'Open platform.experientiallabs.ai and copy your xpl_... API key.',
      'Paste the key below — BrandPilot connects to api.experientiallabs.ai/v1 and loads all available models.',
      'Pick DeepSeek, Claude Haiku, GPT-6 Luna, or Gemini from the model dropdown anytime.',
    ],
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare Workers AI',
    tagline: 'Free-tier AI image generation (FLUX.1 & Stable Diffusion XL)',
    freeTier: 'Free tier',
    dailyLimit: 200,
    limitLabel: '10,000 Neurons/day (~150–200 images/day)',
    isFree: true,
    capabilities: ['image', 'content'],
    setupUrl: 'https://dash.cloudflare.com/',
    setupSteps: [
      'Open Cloudflare Dashboard and sign in or create a free account.',
      'Copy your Account ID from the right sidebar of Workers & Pages (or the dashboard URL).',
      'Go to My Profile → API Tokens → Create Token using the "Workers AI" template.',
      'Paste Account ID and Token below — BrandPilot will auto-discover image models.',
    ],
  },
  {
    id: 'ollama',
    name: 'Ollama (Local)',
    tagline: 'Run open-source language models locally at zero cost',
    freeTier: 'Local · Free',
    dailyLimit: null,
    limitLabel: 'Unlimited (runs on your hardware)',
    isFree: true,
    capabilities: ['chat', 'content', 'local', 'streaming'],
    setupUrl: 'https://ollama.com/download',
    setupSteps: [
      'Install Ollama from ollama.com and start it.',
      'Pull a model in terminal, e.g.: ollama pull llama3.2',
      'Click "Detect local" or "Connect" — installed models are discovered automatically.',
    ],
  },
  {
    id: 'comfyui',
    name: 'ComfyUI (Local)',
    tagline: 'Local Stable Diffusion / FLUX node workflows',
    freeTier: 'Local · Free',
    dailyLimit: null,
    limitLabel: 'Unlimited (runs on your GPU)',
    isFree: true,
    capabilities: ['image', 'local'],
    setupUrl: 'https://github.com/comfyanonymous/ComfyUI',
    setupSteps: [
      'Start your local ComfyUI server (default http://127.0.0.1:8188).',
      'Click "Detect local" — BrandPilot checks reachable checkpoints automatically.',
    ],
  },
  {
    id: 'openai',
    name: 'ChatGPT / OpenAI',
    tagline: 'Optional paid API or future OAuth integration',
    freeTier: 'Paid / OAuth',
    dailyLimit: null,
    limitLabel: 'Pay-as-you-go API (blocked in Free-Only Mode)',
    isFree: false,
    capabilities: ['chat', 'reasoning', 'content', 'streaming'],
    setupUrl: 'https://platform.openai.com/api-keys',
    setupSteps: [
      'Optional: connect an OpenAI API key or an approved ChatGPT OAuth client.',
      'Requires disabling Free-Only Mode if using paid API billing.',
    ],
  },
]

export interface ProviderSummary {
  connected: boolean
  model: string
  models: string[]
  endpoint?: string
  accountIdMasked?: string
  connectedAt?: number
  usage?: {
    requests: number
    images: number
    tokens?: number
    todayRequests?: number
    todayImages?: number
    lastUsed: number | null
    last429At?: number | null
  }
}

export interface TestResult {
  ok: boolean
  model?: string
  models?: string[]
  checks: Record<string, { ok: boolean; detail: string } | number>
}

export interface LocalDetection {
  ollama: { running: boolean; endpoint: string; models: string[] }
  comfyui: { running: boolean; endpoint: string; checkpoints: string[] }
}

function headers() {
  const uid = useAuth.getState().user?.id ?? 'guest'
  return { 'Content-Type': 'application/json', 'X-User-Id': uid }
}

interface ProviderStore {
  summaries: Partial<Record<ProviderId, ProviderSummary>>
  local: LocalDetection | null
  backendUp: boolean
  freeOnly: boolean
  preferredChat: ProviderId | null
  preferredModel: string | null
  loading: boolean
  setFreeOnly: (v: boolean) => void
  setPreferredChat: (id: ProviderId | null, model?: string | null) => void
  refresh: () => Promise<void>
  detectLocal: () => Promise<LocalDetection | null>
  connect: (id: ProviderId, payload: Record<string, string>) => Promise<{ ok: boolean; error?: string }>
  test: (id: ProviderId) => Promise<TestResult & { error?: string }>
  disconnect: (id: ProviderId) => Promise<void>
}

export const useProviders = create<ProviderStore>((set, get) => ({
  summaries: {},
  local: null,
  backendUp: true,
  freeOnly: true,
  preferredChat: null,
  preferredModel: null,
  loading: false,
  setFreeOnly: (freeOnly) => set({ freeOnly }),
  setPreferredChat: (preferredChat, model = null) => set({ preferredChat, preferredModel: model }),
  refresh: async () => {
    set({ loading: true })
    try {
      const r = await fetch('/api/providers', { headers: headers() })
      if (!r.ok) throw new Error()
      const j = (await r.json()) as { providers: Partial<Record<ProviderId, ProviderSummary>> }
      set({ summaries: j.providers ?? {}, backendUp: true, loading: false })
    } catch {
      set({ backendUp: false, loading: false })
    }
  },
  detectLocal: async () => {
    try {
      const r = await fetch('/api/local/detect', { headers: headers() })
      if (!r.ok) return null
      const local = (await r.json()) as LocalDetection
      set({ local, backendUp: true })
      return local
    } catch {
      set({ backendUp: false })
      return null
    }
  },
  connect: async (id, payload) => {
    try {
      const r = await fetch(`/api/providers/${id}/connect`, { method: 'POST', headers: headers(), body: JSON.stringify(payload) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) return { ok: false, error: j.error ?? `HTTP ${r.status}` }
      await get().refresh()
      return { ok: true }
    } catch (e) {
      return { ok: false, error: (e as Error).message }
    }
  },
  test: async (id) => {
    try {
      const r = await fetch(`/api/providers/${id}/test`, { method: 'POST', headers: headers() })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) return { ok: false, checks: {}, error: j.error ?? `HTTP ${r.status}` }
      return j as TestResult
    } catch (e) {
      return { ok: false, checks: {}, error: (e as Error).message }
    }
  },
  disconnect: async (id) => {
    await fetch(`/api/providers/${id}/disconnect`, { method: 'POST', headers: headers() }).catch(() => {})
    await get().refresh()
  },
}))
