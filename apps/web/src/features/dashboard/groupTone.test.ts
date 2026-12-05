import { describe, expect, it } from 'vitest'
import type { IndexBundle, IndexRow } from '@defi-dna/data'
import { buildRows, groupRows, groupTone } from './rows.ts'

/** Aave v3 and Aave v4 are versions of one protocol: the dashboard folds them into one group. */
const aave = (v3: Partial<IndexRow>, v4: Partial<IndexRow>) => {
  const index: IndexBundle = {
    generatedAt: '2026-12-02T00:00:00.000Z',
    rows: [
      { id: 'aave-v3', tvl: 2, feeds: {}, ...v3 },
      { id: 'aave-v4', tvl: 1, feeds: {}, ...v4 },
    ],
  }
  const group = groupRows(buildRows(index)).find((candidate) =>
    candidate.rows.some((row) => row.protocol.id === 'aave-v3'),
  )
  if (!group || group.rows.length < 2) throw new Error('Aave versions are not grouped')
  return group
}

describe('groupTone with collection errors', () => {
  it('reads a group from its covered versions, not from a version we failed to read', () => {
    const group = aave(
      { feeds: { pigi: true }, readings: { pigi: 'negative' } },
      { feeds: { pigi: false }, errors: ['pigi'] },
    )
    expect(groupTone(group, 'pigi')).toBe('neg')
  })

  it('is a collection error when every version failed, not a gap', () => {
    const group = aave({ errors: ['pigi'] }, { errors: ['pigi'] })
    expect(groupTone(group, 'pigi')).toBe('error')
  })

  it('is a collection error when one version failed and the others have nothing', () => {
    const group = aave({ errors: ['pigi'] }, {})
    expect(groupTone(group, 'pigi')).toBe('error')
  })

  it('keeps the other rules: differing readings are informational, no data is none', () => {
    const differing = aave(
      { feeds: { pigi: true }, readings: { pigi: 'negative' } },
      { feeds: { pigi: true }, readings: { pigi: 'positive' } },
    )
    expect(groupTone(differing, 'pigi')).toBe('inf')
    expect(groupTone(aave({}, {}), 'pigi')).toBe('none')
  })
})
