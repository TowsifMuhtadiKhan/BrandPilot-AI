import { useAuth } from '@/store/useAuth'
import { useProviders, type ProviderId } from './providers'

export type TaskKind = 'chat' | 'strategy' | 'caption' | 'image' | 'poster_bg'

/**
 * Free-first intelligent model routing:
 *  - Text / strategy / captions: Gemini (free tier) -> Ollama (local free) -> OpenAI (only if Free-Only Mode is off)
 *  - Image / poster background: Cloudflare Workers AI (free tier) -> ComfyUI (local free)
 */
export function routeProvider(kind: TaskKind): { provider: ProviderId; model: string } | null {
  const { summaries, freeOnly, preferredChat, preferredModel } = useProviders.getState()
  if (kind === 'image' || kind === 'poster_bg') {
    if (summaries.cloudflare?.connected) return { provider: 'cloudflare', model: summaries.cloudflare.model }
    if (summaries.experiential?.connected) return { provider: 'experiential', model: 'chatgpt-image-latest' }
    if (summaries.comfyui?.connected) return { provider: 'comfyui', model: summaries.comfyui.model }
    return null
  }
  if (preferredChat && summaries[preferredChat]?.connected && (!freeOnly || preferredChat !== 'openai')) {
    return { provider: preferredChat, model: preferredModel || summaries[preferredChat]!.model }
  }
  if (summaries.gemini?.connected) return { provider: 'gemini', model: summaries.gemini.model }
  if (summaries.experiential?.connected) return { provider: 'experiential', model: summaries.experiential.model }
  if (summaries.ollama?.connected) return { provider: 'ollama', model: summaries.ollama.model }
  if (!freeOnly && summaries.openai?.connected) return { provider: 'openai', model: summaries.openai.model }
  return null
}

export async function generateImage(prompt: string, providerId?: ProviderId): Promise<{ dataUrl: string; model: string }> {
  const route = providerId ? { provider: providerId, model: useProviders.getState().summaries[providerId]?.model ?? '' } : routeProvider('image')
  if (!route) throw new Error('No free image provider is connected. Connect Cloudflare Workers AI first.')
  const uid = useAuth.getState().user?.id ?? 'guest'
  const r = await fetch('/api/ai/image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-User-Id': uid },
    body: JSON.stringify({ provider: route.provider, model: route.model, prompt }),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error ?? `Image generation failed (${r.status})`)
  void useProviders.getState().refresh()
  return j as { dataUrl: string; model: string }
}
