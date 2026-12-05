import { describe, expect, it } from 'vitest'
import type { Feed, FeedData } from '@defi-dna/data'
import { COVERAGE_LABELS, TONE_LABELS, coverageFromIndex, coverageOf } from './status.ts'

const feed = (assesses: Feed['assesses']): Feed => ({
  id: 'example',
  name: 'Example Feed',
  topic: 'Risk',
  focus: 'Rates things.',
  assesses,
  homepage: 'https://example.com',
  enabled: true,
})
const ok: FeedData = { status: 'ok', value: '24 vaults rated', since: '2026-11-30T00:00:00.000Z' }

describe('coverage', () => {
  it('names the four coverage states', () => {
    expect(COVERAGE_LABELS).toEqual({
      covered: 'Covered',
      partial: 'Partial',
      none: 'Not yet covered',
      error: 'Collection error',
    })
    // The grey dot and the coverage label say the same thing.
    expect(TONE_LABELS.none).toBe(COVERAGE_LABELS.none)
  })

  it('calls a reading partial when the feed rates individual vaults, not the protocol', () => {
    expect(coverageOf(feed('vault'), ok)).toBe('partial')
    for (const scope of ['protocol', 'deployment', 'vault-protocol'] as const) {
      expect(coverageOf(feed(scope), ok)).toBe('covered')
    }
  })

  it('keeps an absence apart from our own failure to read', () => {
    expect(coverageOf(feed('vault'))).toBe('none')
    expect(coverageOf(feed('vault'), { status: 'none', since: ok.since })).toBe('none')
    expect(coverageOf(feed('protocol'), { status: 'error', since: ok.since })).toBe('error')
    expect(coverageOf(feed('vault'), { status: 'error', since: ok.since })).toBe('error')
  })

  it('reads the same from a dashboard row', () => {
    expect(coverageFromIndex({ feeds: { example: true } }, feed('vault'))).toBe('partial')
    expect(coverageFromIndex({ feeds: { example: true } }, feed('deployment'))).toBe('covered')
    expect(coverageFromIndex({ feeds: { example: false } }, feed('vault'))).toBe('none')
    expect(coverageFromIndex({ feeds: {} }, feed('protocol'))).toBe('none')
  })
})
