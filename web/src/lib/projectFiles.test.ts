import { describe, expect, it } from 'vitest'
import { contextFrom, defaultFiles, subtreeIds, withFiles } from './projectFiles'

describe('projectFiles', () => {
  it('creates instructions, assets and notes by default', () => {
    expect(defaultFiles().map((f) => f.kind)).toEqual(['instructions', 'assets', 'notes'])
  })
  it('migrates legacy instructions into the Instructions file', () => {
    const p = withFiles({ instructions: 'Be formal' })
    expect(p.files.find((f) => f.kind === 'instructions')!.content).toBe('Be formal')
    expect(p.instructions).toBe('')
  })
  it('is idempotent and keeps user edits', () => {
    const once = withFiles({ name: 'A' })
    once.files[0].content = 'edited'
    expect(withFiles(once).files[0].content).toBe('edited')
    expect(withFiles(once).files).toHaveLength(3)
  })
  it('only includes files flagged inContext, with content', () => {
    const p = withFiles({ name: 'A' })
    p.files[2].content = 'private notes' // Notes: not in context
    const ctx = contextFrom(p)
    expect(ctx).toContain('Project file: Instructions')
    expect(ctx).not.toContain('private notes')
  })
  it('collects nested folder contents and excludes folders from AI context', () => {
    const p = withFiles({ name: 'A' })
    const folder = { ...p.files[2], id: 'f', name: 'Campaigns', folder: true, system: false, parentId: null, content: 'x' }
    const child = { ...p.files[2], id: 'c', name: 'Eid', system: false, parentId: 'f', inContext: true, content: 'eid copy' }
    const files = [...p.files, folder, child]
    expect([...subtreeIds(files, 'f')].sort()).toEqual(['c', 'f'])
    const ctx = contextFrom({ ...p, files })
    expect(ctx).toContain('eid copy')
    expect(ctx).not.toContain('Campaigns')
  })
})
