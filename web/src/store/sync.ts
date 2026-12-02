import type { User } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { useApp } from './useApp'
import { withFiles } from '@/lib/projectFiles'
import { abortAllRuns, recoverInterrupted } from '@/tasks/engine'

/**
 * Per-account data isolation:
 *  1. Local cache is namespaced per user id (guest data lives under its own key).
 *  2. When Supabase is configured the same state is mirrored to public.user_state, protected by RLS (see supabase/migrations).
 * Provider credentials (API keys) are never uploaded.
 */
const keyFor = (u: User | null) => (u ? `brandpilot-ai-v1:${u.id}` : 'brandpilot-ai-v1')
const metaKey = (id: string) => `brandpilot-synced:${id}`

let unsub: (() => void) | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let applying = false

function snapshot() {
  const s = useApp.getState()
  return { projects: s.projects, threads: s.threads, messages: s.messages, assets: s.assets, automations: s.automations, tasks: s.tasks, prefs: s.prefs, theme: s.theme, taskPanel: s.taskPanel }
}

async function push(uid: string) {
  if (!supabase) return
  const now = new Date().toISOString()
  const { error } = await supabase.from('user_state').upsert({ user_id: uid, data: snapshot(), updated_at: now })
  if (error) useApp.getState().toast(`Could not sync to your account: ${error.message}`, 'error')
  else localStorage.setItem(metaKey(uid), now)
}

export async function bindUser(user: User | null) {
  unsub?.()
  unsub = null
  clearTimeout(timer)
  abortAllRuns()
  useApp.getState().stop()
  applying = true
  const targetKey = keyFor(user)
  const hasSaved = !!localStorage.getItem(targetKey)
  useApp.persist.setOptions({ name: targetKey })
  if (hasSaved) {
    // Rehydrate FIRST so in-memory state from a previous user is never written over targetKey.
    await useApp.persist.rehydrate()
    useApp.setState({ activeFile: null, panel: null, streamingThreadId: null, toasts: [] })
  } else {
    useApp.getState().resetData()
  }
  recoverInterrupted()

  if (user && supabase) {
    const { data, error } = await supabase.from('user_state').select('data, updated_at').eq('user_id', user.id).maybeSingle()
    if (error) useApp.getState().toast(`Could not load your account data: ${error.message}`, 'error')
    const last = localStorage.getItem(metaKey(user.id))
    if (data && (!last || data.updated_at > last)) {
      const remote = data.data as { projects?: Parameters<typeof withFiles>[0][] }
      useApp.setState({ ...(remote as object), projects: (remote.projects ?? []).map((p) => withFiles(p)) } as never)
      recoverInterrupted()
      localStorage.setItem(metaKey(user.id), data.updated_at)
    } else if (!error) await push(user.id)
  }
  applying = false

  if (user && supabase) {
    unsub = useApp.subscribe(() => {
      if (applying) return
      clearTimeout(timer)
      timer = setTimeout(() => void push(user.id), 2500)
    })
  }
}


