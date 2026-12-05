import { fakeContext } from '@defi-dna/core/testing'
import { describe, expect, it } from 'vitest'
import listing from './fixtures/protocols2.json' with { type: 'json' }
import notes from './notes.json' with { type: 'json' }
import adapter from './index.ts'

const LIST = 'https://api.llama.fi/lite/protocols2'
const mapping = { 'aave-v3': ['1599'] }

describe('tvl notes', () => {
  it('explains a row DefiLlama does not list with the curated note and its source, and gives no figure', async () => {
    const ctx = fakeContext({ [LIST]: listing }, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const vaults = await adapter.collect({
      protocol: { id: 'morpho-vaults', name: 'Morpho Vaults', category: 'lending' },
      ctx,
      prepared,
    })
    expect(vaults).toEqual({
      value: null,
      note: notes['morpho-vaults'].note,
      url: notes['morpho-vaults'].url,
    })
    expect(ctx.requests).toEqual([LIST])
  })

  it('still gives nothing for an unmapped row that has no note', async () => {
    const ctx = fakeContext({ [LIST]: listing }, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const pendle = await adapter.collect({
      protocol: { id: 'pendle', name: 'Pendle', category: 'yield' },
      ctx,
      prepared,
    })
    expect(pendle).toBeNull()
  })
})
