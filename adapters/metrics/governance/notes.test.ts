import { fakeContext } from '@defi-dna/core/testing'
import { describe, expect, it } from 'vitest'
import notes from './notes.json' with { type: 'json' }
import adapter, { type Prepared } from './index.ts'

const prepared: Prepared = {
  block: 1,
  observedAt: '2026-12-01T00:00:00.000Z',
  systems: new Map(),
}
const protocol = (id: string) => ({ id, name: id, category: 'lending' })

describe('governance notes', () => {
  it.each(['liquity-v1', 'liquity-v2', 'mellow', 'morpho-vaults'] as const)(
    'explains why %s has nothing read on-chain, with the source, without a request',
    async (id) => {
      const ctx = fakeContext({}, { mapping: { 'morpho-blue': ['morpho-dao'] } })
      const result = await adapter.collect({ protocol: protocol(id), ctx, prepared })
      expect(result).toEqual({ value: null, note: notes[id].note, url: notes[id].url })
      expect(ctx.requests).toEqual([])
    },
  )

  it('still gives nothing for an unmapped row that has no note', async () => {
    const ctx = fakeContext({}, { mapping: {} })
    expect(await adapter.collect({ protocol: protocol('pendle'), ctx, prepared })).toBeNull()
  })
})
