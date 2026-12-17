import type { Feed, FeedBrief } from '@defi-dna/data'
import { describe, expect, it } from 'vitest'
import type { Tone } from '../../shared/lib/status.ts'
import { assessmentItems, scopeChip } from './assessments.ts'

const feed = (id: string, assesses: Feed['assesses'] = 'protocol'): Feed => ({
  id,
  name: id,
  topic: 'Risk',
  focus: 'Rates things.',
  assesses,
  homepage: 'https://example.com',
  enabled: true,
})

const brief = (value: string): FeedBrief => ({ value })

const items = (
  feeds: Feed[],
  tones: Record<string, Tone>,
  briefs: Record<string, FeedBrief> = {},
) => assessmentItems(feeds, tones, briefs)

describe('assessmentItems', () => {
  const feeds = [feed('neg'), feed('pos'), feed('gap'), feed('err'), feed('info'), feed('mid')]

  it('keeps a gap as an empty mark after the readings, and a failed read before it', () => {
    const shown = items(feeds, {
      neg: 'neg',
      pos: 'pos',
      gap: 'none',
      err: 'error',
      info: 'inf',
      mid: 'neu',
    })
    expect(shown.map((item) => item.feed.id)).toEqual(['pos', 'mid', 'info', 'neg', 'err', 'gap'])
    expect(shown.find((item) => item.feed.id === 'gap')?.tone).toBe('none')
  })

  it('keeps registry order inside one reading', () => {
    const shown = items([feed('b'), feed('a')], { b: 'pos', a: 'pos' }, { a: brief('A') })
    expect(shown.map((item) => item.feed.id)).toEqual(['b', 'a'])
    expect(shown[1]?.brief?.value).toBe('A')
  })

  it('draws a feed the row never mentions as an empty mark, without a quote', () => {
    const shown = items([feed('only')], {}, { only: brief('leftover') })
    expect(shown.map((item) => item.tone)).toEqual(['none'])
    expect(shown[0]?.brief).toBeUndefined()
  })
})

describe('scopeChip', () => {
  it('names the object when it is not the protocol alone', () => {
    expect(scopeChip(feed('p', 'protocol'))).toBeUndefined()
    expect(scopeChip(feed('v', 'vault'))).toBe('vaults')
    expect(scopeChip(feed('d', 'deployment'))).toBe('deployment')
  })
})
