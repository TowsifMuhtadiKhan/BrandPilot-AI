import { describe, expect, it } from 'vitest'
import { parseSegments } from './cards'

describe('parseSegments', () => {
  it('extracts valid cards and keeps text', () => {
    const s = parseSegments('Hi\n```brandpilot-card\n{"type":"suggestions","items":["a"]}\n```\nBye')
    expect(s.map((x) => x.kind)).toEqual(['text', 'card', 'text'])
  })
  it('drops invalid or unknown cards', () => {
    const s = parseSegments('```brandpilot-card\n{"type":"run_js","code":"alert(1)"}\n```')
    expect(s).toEqual([])
  })
  it('hides unclosed streaming fence', () => {
    const s = parseSegments('Hello ```brandpilot-card\n{"type":')
    expect(s).toEqual([{ kind: 'text', text: 'Hello ' }])
  })
  it('extracts poster_studio cards with defaults', () => {
    const s = parseSegments('```brandpilot-card\n{"type":"poster_studio","imagePrompt":"minimal dark studio"}\n```')
    expect(s).toHaveLength(1)
    expect(s[0].kind === 'card' && s[0].card.type === 'poster_studio').toBe(true)
  })
})
