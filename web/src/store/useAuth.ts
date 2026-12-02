import { create } from 'zustand'
import type { User } from '@supabase/supabase-js'
import { nanoid } from 'nanoid'
import { supabase } from '@/lib/supabase'
import { bindUser } from './sync'
import { useChatGPT } from '@/ai/chatgptAuth'

interface LocalRecord {
  id: string
  email: string
  salt: string
  hash: string
}

const USERS_KEY = 'brandpilot-local-users'
const SESSION_KEY = 'brandpilot-local-session'

async function hashPassword(password: string, salt: string): Promise<string> {
  const bytes = new TextEncoder().encode(`${salt}:${password}`)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

function readLocalUsers(): LocalRecord[] {
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY) ?? '[]') as LocalRecord[]
  } catch {
    return []
  }
}

function toUser(rec: LocalRecord): User {
  return { id: rec.id, email: rec.email, app_metadata: {}, user_metadata: {}, aud: 'local', created_at: '' }
}

interface AuthState {
  user: User | null
  /** false until the initial session lookup (and per-user data load) finished */
  ready: boolean
  recovery: boolean
  init: () => Promise<void>
  signUp: (email: string, password: string) => Promise<string | null>
  signIn: (email: string, password: string) => Promise<string | null>
  google: () => Promise<string | null>
  forgot: (email: string) => Promise<string | null>
  updatePassword: (password: string) => Promise<string | null>
  signOut: () => Promise<void>
}

let started = false

export const useAuth = create<AuthState>((set) => ({
  user: null,
  ready: false,
  recovery: false,
  init: async () => {
    if (started) return
    started = true
    if (!supabase) {
      const uid = localStorage.getItem(SESSION_KEY)
      const rec = uid ? readLocalUsers().find((u) => u.id === uid) : undefined
      const user = rec ? toUser(rec) : null
      await bindUser(user)
      return set({ user, ready: true })
    }
    const { data } = await supabase.auth.getSession()
    await bindUser(data.session?.user ?? null)
    set({ user: data.session?.user ?? null, ready: true })
    supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'PASSWORD_RECOVERY') set({ recovery: true })
      const next = session?.user ?? null
      const prev = useAuth.getState().user
      if ((next?.id ?? null) !== (prev?.id ?? null)) {
        set({ ready: false })
        await bindUser(next)
        set({ user: next, ready: true })
      }
    })
  },
  signUp: async (email, password) => {
    const clean = email.trim().toLowerCase()
    if (!supabase) {
      const users = readLocalUsers()
      if (users.some((u) => u.email === clean)) return 'An account with this email already exists.'
      const salt = nanoid(12)
      const rec: LocalRecord = { id: `local_${nanoid(10)}`, email: clean, salt, hash: await hashPassword(password, salt) }
      localStorage.setItem(USERS_KEY, JSON.stringify([...users, rec]))
      localStorage.setItem(SESSION_KEY, rec.id)
      const user = toUser(rec)
      await bindUser(user)
      set({ user })
      return null
    }
    const { data, error } = await supabase.auth.signUp({ email: clean, password, options: { emailRedirectTo: window.location.origin } })
    if (error) return error.message
    return data.session ? null : 'VERIFY'
  },
  signIn: async (email, password) => {
    const clean = email.trim().toLowerCase()
    if (!supabase) {
      const rec = readLocalUsers().find((u) => u.email === clean)
      if (!rec || (await hashPassword(password, rec.salt)) !== rec.hash) return 'Invalid email or password.'
      localStorage.setItem(SESSION_KEY, rec.id)
      const user = toUser(rec)
      await bindUser(user)
      set({ user })
      return null
    }
    const { error } = await supabase.auth.signInWithPassword({ email: clean, password })
    return error ? error.message : null
  },
  google: async () => {
    if (!supabase) return 'Google sign-in requires Supabase configuration in web/.env.'
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } })
    return error ? error.message : null
  },
  forgot: async (email) => {
    if (!supabase) return 'Password reset emails require Supabase configuration in web/.env.'
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
    return error ? error.message : null
  },
  updatePassword: async (password) => {
    const { error } = await supabase!.auth.updateUser({ password })
    if (!error) set({ recovery: false })
    return error ? error.message : null
  },
  signOut: async () => {
    useChatGPT.getState().disconnect()
    if (!supabase) {
      localStorage.removeItem(SESSION_KEY)
      await bindUser(null)
      return set({ user: null })
    }
    await supabase.auth.signOut()
  },
}))
