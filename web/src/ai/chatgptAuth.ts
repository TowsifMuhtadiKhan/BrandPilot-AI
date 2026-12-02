import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/**
 * "Sign in with ChatGPT" (OAuth 2.0 + OIDC, Authorization Code + PKCE) connector, kept separate from app authentication.
 *
 * Honest limitations:
 *  - Requires an OAuth client registered with OpenAI (VITE_OPENAI_OAUTH_CLIENT_ID) and this app's callback URL allow-listed.
 *    Without it the Connect button is disabled and the UI says why.
 *  - Endpoints come from OpenAI's OIDC discovery document, not hard-coded.
 *  - Whether the issued token is accepted for model calls depends on the scopes OpenAI grants to your client and the user's plan.
 *    Failed calls surface the provider's actual error; nothing is simulated.
 *  - Tokens are kept in this browser (dev stage). Production should hold them on the backend.
 */
const ISSUER = 'https://auth.openai.com'
export const CLIENT_ID = import.meta.env.VITE_OPENAI_OAUTH_CLIENT_ID as string | undefined
const SCOPES = (import.meta.env.VITE_OPENAI_OAUTH_SCOPES as string | undefined) ?? 'openid profile email offline_access'
export const CALLBACK_PATH = '/auth/openai/callback'
const redirectUri = () => window.location.origin + CALLBACK_PATH

interface Conn {
  status: 'disconnected' | 'connected' | 'expired'
  accessToken?: string
  refreshToken?: string
  expiresAt?: number
  scopes?: string
  email?: string
  error?: string
  disconnect: () => void
}

export const useChatGPT = create<Conn>()(
  persist(
    (set) => ({ status: 'disconnected', disconnect: () => set({ status: 'disconnected', accessToken: undefined, refreshToken: undefined, expiresAt: undefined, scopes: undefined, email: undefined, error: undefined }) }),
    { name: 'brandpilot-chatgpt-conn' },
  ),
)

const b64url = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

async function discovery() {
  const r = await fetch(`${ISSUER}/.well-known/openid-configuration`)
  if (!r.ok) throw new Error('Could not load OpenAI OIDC configuration')
  return (await r.json()) as { authorization_endpoint: string; token_endpoint: string }
}

export async function startChatGPTConnect() {
  if (!CLIENT_ID) throw new Error('VITE_OPENAI_OAUTH_CLIENT_ID is not set')
  const d = await discovery()
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)))
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)))
  sessionStorage.setItem('bp-openai-pkce', JSON.stringify({ verifier, state, returnTo: window.location.pathname }))
  const u = new URL(d.authorization_endpoint)
  u.search = new URLSearchParams({ response_type: 'code', client_id: CLIENT_ID, redirect_uri: redirectUri(), scope: SCOPES, state, code_challenge: challenge, code_challenge_method: 'S256' }).toString()
  window.location.assign(u.toString())
}

/** Call once on startup. Handles the redirect back from OpenAI. */
export async function handleChatGPTCallback() {
  if (window.location.pathname !== CALLBACK_PATH) return
  const q = new URLSearchParams(window.location.search)
  const saved = JSON.parse(sessionStorage.getItem('bp-openai-pkce') ?? 'null') as { verifier: string; state: string } | null
  sessionStorage.removeItem('bp-openai-pkce')
  const fail = (error: string) => useChatGPT.setState({ status: 'disconnected', error })
  try {
    if (q.get('error')) throw new Error(q.get('error_description') ?? q.get('error')!)
    if (!saved || saved.state !== q.get('state') || !q.get('code')) throw new Error('Invalid authorization response (state mismatch)')
    const d = await discovery()
    const r = await fetch(d.token_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code: q.get('code')!, redirect_uri: redirectUri(), client_id: CLIENT_ID!, code_verifier: saved.verifier }),
    })
    const j = await r.json()
    if (!r.ok) throw new Error(j.error_description ?? j.error ?? `Token exchange failed (${r.status})`)
    let email: string | undefined
    try { email = JSON.parse(atob(String(j.id_token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email } catch { /* optional */ }
    useChatGPT.setState({ status: 'connected', accessToken: j.access_token, refreshToken: j.refresh_token, expiresAt: Date.now() + (j.expires_in ?? 3600) * 1000, scopes: j.scope ?? SCOPES, email, error: undefined })
  } catch (e) {
    fail((e as Error).message)
  } finally {
    window.history.replaceState({}, '', '/')
  }
}

/** Returns a valid bearer token (refreshing when needed) or throws a reconnect-required error. */
export async function chatgptBearer(): Promise<string> {
  const c = useChatGPT.getState()
  if (c.status === 'disconnected' || !c.accessToken) throw new Error('ChatGPT account is not connected. Connect it in Settings.')
  if (c.expiresAt && c.expiresAt - 30_000 > Date.now()) return c.accessToken
  if (c.refreshToken && CLIENT_ID) {
    const d = await discovery()
    const r = await fetch(d.token_endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: c.refreshToken, client_id: CLIENT_ID }) })
    const j = await r.json()
    if (r.ok) {
      useChatGPT.setState({ accessToken: j.access_token, refreshToken: j.refresh_token ?? c.refreshToken, expiresAt: Date.now() + (j.expires_in ?? 3600) * 1000, status: 'connected' })
      return j.access_token
    }
  }
  useChatGPT.setState({ status: 'expired' })
  throw new Error('ChatGPT connection expired. Reconnect it in Settings.')
}
