import { z } from 'zod'

/**
 * Validated structured format for AI-requested UI components.
 * The model emits a fenced block:  ```brandpilot-card\n{json}\n```
 * Only whitelisted card types below are ever rendered; anything else is shown as plain text.
 * No AI-generated code is ever executed.
 */
export const cardSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('project_creation'),
    name: z.string().max(80).default(''),
    description: z.string().max(500).default(''),
    category: z.string().max(60).default(''),
    objectives: z.string().max(500).default(''),
    language: z.string().max(40).default('English'),
  }),
  z.object({
    type: z.literal('task_plan'),
    name: z.string().min(1).max(100),
    steps: z
      .array(z.object({ title: z.string().min(1).max(100), prompt: z.string().min(1).max(1500), parallel: z.boolean().optional(), approvalBefore: z.boolean().optional() }))
      .min(2)
      .max(8),
  }),
  z.object({
    type: z.literal('poster_studio'),
    title: z.string().max(120).default('Branded Poster'),
    layout: z.enum(['bold_bottom', 'minimal_center', 'top_banner', 'clean_frame']).default('bold_bottom'),
    imagePrompt: z.string().max(1000),
    headline: z.string().max(140).default(''),
    subtext: z.string().max(300).default(''),
    cta: z.string().max(60).default(''),
    brandColor: z.string().max(20).default('#84cc16'),
  }),
  z.object({
    type: z.literal('question_card'),
    title: z.string().max(120).default('Quick details before generating'),
    questions: z
      .array(
        z.object({
          question: z.string().min(1).max(200),
          recommended: z.string().max(120).default(''),
          options: z.array(z.string().max(120)).min(1).max(5),
        }),
      )
      .min(1)
      .max(4),
  }),
  z.object({
    type: z.literal('suggestions'),
    items: z.array(z.string().max(120)).min(1).max(6),
  }),
])
export type Card = z.infer<typeof cardSchema>

export type Segment = { kind: 'text'; text: string } | { kind: 'card'; card: Card; index: number }

const FENCE = /```brandpilot-card\s*\n([\s\S]*?)```/g

/** Splits message content into markdown text and validated cards. Invalid cards are dropped. */
export function parseSegments(content: string): Segment[] {
  const out: Segment[] = []
  let last = 0
  let index = 0
  for (const m of content.matchAll(FENCE)) {
    if (m.index > last) out.push({ kind: 'text', text: content.slice(last, m.index) })
    try {
      const parsed = cardSchema.safeParse(JSON.parse(m[1]))
      if (parsed.success) out.push({ kind: 'card', card: parsed.data, index: index++ })
    } catch {
      /* malformed card: ignore */
    }
    last = m.index + m[0].length
  }
  // Hide a partially streamed (unclosed) card fence
  const rest = content.slice(last)
  const open = rest.indexOf('```brandpilot-card')
  const tail = open === -1 ? rest : rest.slice(0, open)
  if (tail) out.push({ kind: 'text', text: tail })

  // Fallback: if a local model wrote plain-text numbered questions instead of a question_card,
  // extract & deduplicate them into an interactive QuestionCard form.
  const hasCard = out.some((s) => s.kind === 'card' && s.card.type === 'question_card')
  if (!hasCard && !out.some((s) => s.kind === 'card' && s.card.type === 'poster_studio')) {
    const qRegex = /(?:^|\n)\s*\d+\.\s+\*{0,2}([^\n?]+\?)\*{0,2}(?:\s*\((?:e\.g\.?,?|for example:?)\s*([^)]+)\))?/gi
    const seen = new Set<string>()
    const questions: { question: string; recommended: string; options: string[] }[] = []
    for (const qm of content.matchAll(qRegex)) {
      const qText = qm[1].trim()
      const norm = qText.toLowerCase().replace(/this (post|poster)/g, 'this')
      if (seen.has(norm)) continue
      seen.add(norm)
      const rawOpts = qm[2]
        ? qm[2].split(/,|\/|\bor\b/i).map((x) => x.trim()).filter((x) => x.length > 0 && x.length <= 60)
        : []
      const options = rawOpts.length > 0 ? rawOpts.slice(0, 4) : ['Use AI default', 'Keep it minimal', 'Vibrant & bold']
      questions.push({ question: qText, recommended: options[0], options })
      if (questions.length >= 4) break
    }
    if (questions.length > 0) {
      out.push({
        kind: 'card',
        index,
        card: { type: 'question_card', title: 'Choose details to continue', questions },
      })
    }
  }
  return out
}

