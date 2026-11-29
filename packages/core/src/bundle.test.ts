import { describe, expect, it } from 'vitest'
import { briefOf } from './bundle.ts'
import type { FeedData } from './types.ts'

const cell = (data: Partial<FeedData>): FeedData => ({
  status: 'ok',
  since: '2026-11-29T00:00:00.000Z',
  value: '47 · red',
  url: 'https://example.com/p',
  ...data,
})

describe('briefOf', () => {
  it('quotes the headline, the first parts and the start of the feed’s text, as published', () => {
    const brief = briefOf(
      cell({
        summary: 'S = 0.4*Trust + 0.3*Liveness + 0.3*Security',
        details: [
          { name: 'Trust', value: '50', description: 'long text that stays on the page' },
          { name: 'Liveness', value: '71' },
        ],
      }),
    )
    expect(brief).toEqual({
      value: '47 · red',
      details: [
        { name: 'Trust', value: '50' },
        { name: 'Liveness', value: '71' },
      ],
      summary: 'S = 0.4*Trust + 0.3*Liveness + 0.3*Security',
    })
  })

  it('counts the parts it leaves out instead of hiding that there are more', () => {
    const details = Array.from({ length: 9 }, (_, index) => ({
      name: `Part ${index}`,
      value: String(index),
    }))
    const brief = briefOf(cell({ details }))
    expect(brief?.details).toHaveLength(6)
    expect(brief?.details?.[5]).toEqual({ name: 'Part 5', value: '5' })
    expect(brief?.more).toBe(3)
  })

  it('cuts a long text at a word and never rewords it', () => {
    const text = `${'Lido is a liquid staking protocol where users deposit ETH. '.repeat(8)}End.`
    const brief = briefOf(cell({ summary: text }))
    expect(brief?.summary?.endsWith('…')).toBe(true)
    expect(brief?.summary?.length).toBeLessThanOrEqual(221)
    expect(text.startsWith(brief?.summary?.slice(0, -1) ?? '!')).toBe(true)
  })

  it('has nothing to quote for a cell without data', () => {
    expect(briefOf(undefined)).toBeNull()
    expect(briefOf(cell({ status: 'none', value: undefined }))).toBeNull()
    expect(briefOf(cell({ status: 'error' }))).toBeNull()
  })
})
