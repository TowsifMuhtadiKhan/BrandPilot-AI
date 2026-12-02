import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useAuth } from '@/store/useAuth'
import { authConfigured } from '@/lib/supabase'

const input = 'w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm outline-none focus:border-accent'
type Mode = 'signin' | 'signup' | 'forgot'

export function AuthScreen() {
  const { signIn, signUp, google, forgot, updatePassword, recovery } = useAuth()
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'error' | 'ok'; text: string } | null>(null)

  const run = async (fn: () => Promise<string | null>, okText?: string) => {
    setBusy(true)
    setMsg(null)
    const r = await fn()
    setBusy(false)
    if (r === 'VERIFY') setMsg({ tone: 'ok', text: 'Account created. Check your inbox and click the verification link, then sign in.' })
    else if (r) setMsg({ tone: 'error', text: r })
    else if (okText) setMsg({ tone: 'ok', text: okText })
  }

  if (recovery)
    return (
      <Shell title="Set a new password">
        <input className={input} type="password" minLength={8} placeholder="New password (min 8 characters)" value={password} onChange={(e) => setPassword(e.target.value)} />
        <Submit busy={busy} disabled={password.length < 8} onClick={() => run(() => updatePassword(password))}>Update password</Submit>
        <Msg m={msg} />
      </Shell>
    )

  return (
    <Shell title={mode === 'signin' ? 'Welcome back' : mode === 'signup' ? 'Create your account' : 'Reset your password'}>
      {mode !== 'forgot' && authConfigured && (
        <>
          <button disabled={busy} onClick={() => run(google)} className="flex w-full items-center justify-center gap-2 rounded-lg border border-border py-2 text-sm hover:bg-panel">
            <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.5 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z" /><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 010-9.4l-7.9-6.1a24 24 0 000 21.6l7.9-6.1z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" /></svg>
            Continue with Google
          </button>
          <div className="my-3 text-center text-xs text-muted">or</div>
        </>
      )}
      <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); if (mode === 'forgot') run(() => forgot(email), 'If that email has an account, a reset link is on its way.'); else run(() => (mode === 'signin' ? signIn(email, password) : signUp(email, password))) }}>
        <input className={input} type="email" required placeholder="Email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        {mode !== 'forgot' && <input className={input} type="password" required minLength={8} placeholder="Password" autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} />}
        <Submit busy={busy} type="submit">{mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}</Submit>
      </form>
      <Msg m={msg} />
      <div className="mt-4 flex justify-between text-xs text-muted">
        {mode === 'signin' ? <button onClick={() => setMode('signup')}>Create an account</button> : <button onClick={() => setMode('signin')}>Back to sign in</button>}
        {mode === 'signin' && authConfigured && <button onClick={() => setMode('forgot')}>Forgot password?</button>}
      </div>
      {!authConfigured && (
        <p className="mt-4 text-center text-xs text-muted">
          Local account mode: each account keeps its own projects, chats, and settings in this browser. Add Supabase keys in <code>web/.env</code> for cloud sync &amp; Google sign-in.
        </p>
      )}
    </Shell>
  )
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <h1 className="mb-1 text-center text-2xl font-semibold tracking-tight">BrandPilot <span className="text-accent">AI</span></h1>
        <p className="mb-6 text-center text-sm text-muted">{title}</p>
        {children}
      </div>
    </div>
  )
}
function Submit({ busy, children, ...p }: { busy: boolean; children: React.ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...p} disabled={busy || p.disabled} className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent py-2 text-sm font-medium text-accent-fg disabled:opacity-50">{busy && <Loader2 size={14} className="animate-spin" />}{children}</button>
}
function Msg({ m }: { m: { tone: 'error' | 'ok'; text: string } | null }) {
  return m ? <p role="alert" className={`mt-3 text-sm ${m.tone === 'error' ? 'text-red-500' : 'text-green-600'}`}>{m.text}</p> : null
}
