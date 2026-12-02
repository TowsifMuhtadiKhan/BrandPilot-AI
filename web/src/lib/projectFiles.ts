import { nanoid } from 'nanoid'

export type FileKind = 'instructions' | 'assets' | 'notes'

export interface ProjectFile {
  id: string
  name: string
  kind: FileKind
  content: string
  /** Included in the AI context for every thread in this project. */
  inContext: boolean
  /** Default files can be cleared but not deleted or renamed. */
  system: boolean
  /** Parent folder id; null/undefined = project root. */
  parentId?: string | null
  /** Folders only organise files; they hold no content and are never sent to the AI. */
  folder?: boolean
  updatedAt: number
}

const INSTRUCTIONS_TEMPLATE = (seed: { name?: string; description?: string; objectives?: string; language?: string }) =>
  `# Instructions for ${seed.name || 'this project'}

Write how the AI should behave in every chat of this project.

## About the business
${seed.description || '- What the business does, who it serves'}

## Goals
${seed.objectives || '- What we want to achieve'}

## Tone & style
- Writing tone (e.g. professional, friendly)
- Language: ${seed.language || 'English'}

## Always / never
- Always: 
- Never: 
`

const ASSETS_TEMPLATE = `# Assets & brand notes

Describe the assets and brand details the AI should know about. File uploads arrive in a later phase; until then keep text details here.

## Logo
- Where it lives / how it should be used

## Colors & fonts
- Primary: 
- Secondary: 

## Products / services
- 

## Contact & links
- Website: 
- Social pages: 
`

export function defaultFiles(seed: Parameters<typeof INSTRUCTIONS_TEMPLATE>[0] = {}): ProjectFile[] {
  const now = Date.now()
  return [
    { id: nanoid(8), name: 'Instructions', kind: 'instructions', content: INSTRUCTIONS_TEMPLATE(seed), inContext: true, system: true, updatedAt: now },
    { id: nanoid(8), name: 'Assets & Brand', kind: 'assets', content: ASSETS_TEMPLATE, inContext: true, system: true, updatedAt: now },
    { id: nanoid(8), name: 'Notes', kind: 'notes', content: '', inContext: false, system: true, updatedAt: now },
  ]
}

interface P { files?: ProjectFile[]; instructions?: string; name?: string; description?: string; objectives?: string; language?: string }

/** Idempotent: guarantees default files exist and migrates the legacy `instructions` string into the Instructions file. */
export function withFiles<T extends P>(p: T): T & { files: ProjectFile[] } {
  const files = p.files && p.files.length ? [...p.files] : defaultFiles(p)
  for (const d of defaultFiles(p)) if (!files.some((f) => f.kind === d.kind && f.system)) files.push(d)
  if (p.instructions?.trim() && !p.files?.length) {
    const i = files.find((f) => f.kind === 'instructions')!
    i.content = p.instructions
  }
  return { ...p, instructions: '', files }
}

const MAX_CONTEXT = 12000

/** Text sent to the model: every file flagged inContext, size-capped. */
export function contextFrom(p?: P): string {
  if (!p) return ''
  const parts = (p.files ?? [])
    .filter((f) => !f.folder && f.inContext && f.content.trim())
    .map((f) => `### Project file: ${f.name}\n${f.content.trim()}`)
  return parts.join('\n\n').slice(0, MAX_CONTEXT)
}

/** Ids of a folder and everything nested inside it. */
export function subtreeIds(files: ProjectFile[], id: string): Set<string> {
  const out = new Set([id])
  let grew = true
  while (grew) {
    grew = false
    for (const f of files) if (f.parentId && out.has(f.parentId) && !out.has(f.id)) { out.add(f.id); grew = true }
  }
  return out
}
