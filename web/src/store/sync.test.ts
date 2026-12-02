import { beforeEach, describe, expect, it } from 'vitest'
import type { User } from '@supabase/supabase-js'

// Minimal browser storage shim for node test environment
const store = new Map<string, string>()
const ls = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => store.set(k, v),
  removeItem: (k: string) => store.delete(k),
  clear: () => store.clear(),
}
Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true })
Object.defineProperty(globalThis, 'window', {
  value: { localStorage: ls, matchMedia: () => ({ matches: true }) },
  configurable: true,
})

const userA = { id: 'user_a', email: 'a@example.com' } as User
const userB = { id: 'user_b', email: 'b@example.com' } as User

describe('bindUser persistence & isolation', () => {
  beforeEach(() => store.clear())

  it('preserves user projects across re-binding (page refresh) and isolates users', async () => {
    const { useApp } = await import('./useApp')
    const { bindUser } = await import('./sync')

    await bindUser(userA)
    useApp.getState().createProject({ name: 'Alpha Project' })
    expect(useApp.getState().projects.map((p) => p.name)).toEqual(['Alpha Project'])

    // Simulate switching to user B -> should start empty
    await bindUser(userB)
    expect(useApp.getState().projects).toEqual([])

    // Simulate page refresh / signing back in as user A -> Alpha Project must still be there!
    await bindUser(userA)
    expect(useApp.getState().projects.map((p) => p.name)).toEqual(['Alpha Project'])
  })
})
