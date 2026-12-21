import type { Feed, FeedBrief } from '@defi-dna/data'
import { describe, expect, it } from 'vitest'
import type { Tone } from '../../shared/lib/status.ts'
import { absentLabel, assessmentItems, scopeChip } from './assessments.ts'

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

  it('drops gaps, keeps a failed read, and scans positive then worse', () => {
    const { shown, absent } = items(feeds, {
      neg: 'neg',
      pos: 'pos',
      gap: 'none',
      err: 'error',
      info: 'inf',
      mid: 'neu',
    })
    expect(shown.map((item) => item.feed.id)).toEqual(['pos', 'mid', 'info', 'neg', 'err'])
    expect(absent).toBe(1)
  })

  it('keeps registry order inside one reading', () => {
    const { shown } = items([feed('b'), feed('a')], { b: 'pos', a: 'pos' }, { a: brief('A') })
    expect(shown.map((item) => item.feed.id)).toEqual(['b', 'a'])
    expect(shown[1]?.brief?.value).toBe('A')
  })

  it('counts a feed the row never mentions as a gap', () => {
    const { shown, absent } = items([feed('only')], {})
    expect(shown).toEqual([])
    expect(absent).toBe(1)
  })
})

describe('scopeChip', () => {
  it('names the object when it is not the protocol alone', () => {
    expect(scopeChip(feed('p', 'protocol'))).toBeUndefined()
    expect(scopeChip(feed('v', 'vault'))).toBe('vaults')
    expect(scopeChip(feed('d', 'deployment'))).toBe('deployment')
  })
})

describe('absentLabel', () => {
  it('says how many feeds publish nothing, and nothing when every feed does', () => {
    expect(absentLabel(0)).toBeNull()
    expect(absentLabel(1)).toBe('1 feed publishes nothing')
    expect(absentLabel(4)).toBe('4 feeds publish nothing')
  })
})
