import { describe, expect, it } from 'vitest'
import type { IndexBundle } from '@defi-dna/data'
import { coverageFromIndex, toneFromIndex } from '../../shared/lib/status.ts'
import { feedById } from '../../shared/lib/registry.ts'
import { EMPTY_QUERY, rowMatches } from './matrix.ts'
import { buildRows } from './rows.ts'

const index: IndexBundle = {
  generatedAt: '2026-12-02T00:00:00.000Z',
  rows: [
    // DeFiScan could not be read for Aave v3 and had no earlier value to keep.
    { id: 'aave-v3', tvl: 10e9, feeds: { defiscan: false }, errors: ['defiscan'] },
    { id: 'curve', tvl: 20e9, feeds: { defiscan: false } },
  ],
}
const rows = buildRows(index)
const row = (id: string) => {
  const found = rows.find((candidate) => candidate.protocol.id === id)
  if (!found) throw new Error(`no row ${id}`)
  return found
}

describe('a feed we failed to read', () => {
  it('is a collection error on the dashboard, never "not yet covered"', () => {
    expect(row('aave-v3').tones['defiscan']).toBe('error')
    expect(row('curve').tones['defiscan']).toBe('none')
    const failed = index.rows[0]
    const defiscan = feedById('defiscan')
    if (!failed || !defiscan) throw new Error('fixture')
    expect(toneFromIndex(failed, 'defiscan')).toBe('error')
    expect(coverageFromIndex(failed, defiscan)).toBe('error')
  })

  it('reads an index without the errors field as before', () => {
    expect(toneFromIndex({ feeds: { defiscan: false } }, 'defiscan')).toBe('none')
  })

  it('is left out of the "not yet covered" filter', () => {
    const query = { ...EMPTY_QUERY, missing: ['defiscan'] }
    expect(rowMatches(row('aave-v3'), query)).toBe(false)
    expect(rowMatches(row('curve'), query)).toBe(true)
  })
})
