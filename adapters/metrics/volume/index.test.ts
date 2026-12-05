import { fakeContext } from '@defi-dna/core/testing'
import { describe, expect, it } from 'vitest'
import overview from './fixtures/overview.json' with { type: 'json' }
import mappingFile from './mapping.json' with { type: 'json' }
import metric from './metric.json' with { type: 'json' }
import adapter from './index.ts'

const OVERVIEW =
  'https://api.llama.fi/overview/aggregators?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true&dataType=dailyVolume'
const mapping = {
  cowswap: ['cowswap'],
  'base-row': ['base-only'],
  'bare-row': ['no-breakdown'],
  'gone-row': ['not-listed'],
}
const row = (id: string, name: string) => ({ id, name, category: 'dex' })
const uncovered = { id: 'aave-v3', name: 'Aave v3', category: 'lending' }

const prepare = async (answer: unknown = overview) => {
  const ctx = fakeContext({ [OVERVIEW]: answer }, { mapping })
  const prepared = adapter.prepare ? await adapter.prepare(ctx) : undefined
  return { ctx, prepared }
}

/** An overview with CoW Swap alone, carrying the given 30-day breakdown. */
const cowWith = (breakdown30d: unknown) => ({
  protocols: [{ name: 'CoWSwap', slug: 'cowswap', breakdown30d }],
})

const collectCow = async (answer: unknown) => {
  const { ctx, prepared } = await prepare(answer)
  return adapter.collect({ protocol: row('cowswap', 'CoW Swap'), ctx, prepared: prepared as never })
}

describe('volume', () => {
  it("shows DefiLlama's own 30-day Ethereum figure, in whole dollars", async () => {
    expect(await collectCow(overview)).toEqual({
      value: 4000000000,
      url: 'https://defillama.com/protocol/cowswap',
      note: 'The 30-day Ethereum figure, as DefiLlama publishes it.',
    })
  })

  it('reads the overview once for every row it covers', async () => {
    const { ctx, prepared } = await prepare()
    for (const id of ['cowswap', 'base-row', 'bare-row'])
      await adapter.collect({ protocol: row(id, id), ctx, prepared: prepared as never })
    expect(ctx.requests).toEqual([OVERVIEW])
  })

  it('says so when DefiLlama publishes no 30-day Ethereum volume, and gives no figure', async () => {
    const { ctx, prepared } = await prepare()
    for (const [id, slug] of [
      ['base-row', 'base-only'],
      ['bare-row', 'no-breakdown'],
    ] as const) {
      const result = await adapter.collect({
        protocol: row(id, 'Example'),
        ctx,
        prepared: prepared as never,
      })
      expect(result).toEqual({
        value: null,
        url: `https://defillama.com/protocol/${slug}`,
        note: 'DefiLlama publishes no 30-day Ethereum volume for Example.',
      })
    }
  })

  it('treats a missing breakdown, a missing Ethereum entry or an empty one as no published volume', async () => {
    for (const breakdown30d of [undefined, null, { base: { CoWSwap: 5 } }, { ethereum: {} }]) {
      expect(await collectCow(cowWith(breakdown30d))).toEqual({
        value: null,
        url: 'https://defillama.com/protocol/cowswap',
        note: 'DefiLlama publishes no 30-day Ethereum volume for CoW Swap.',
      })
    }
  })

  it('says so when DefiLlama no longer lists the aggregator', async () => {
    const { ctx, prepared } = await prepare()
    const result = await adapter.collect({
      protocol: row('gone-row', 'Example'),
      ctx,
      prepared: prepared as never,
    })
    expect(result).toEqual({
      value: null,
      url: 'https://defillama.com/protocol/not-listed',
      note: 'DefiLlama lists no DEX aggregator volume for Example.',
    })
  })

  it('fails the whole source when the overview cannot be read or is malformed, so every previous value is kept and the failure is reported', async () => {
    const valid = { name: 'CoWSwap', slug: 'cowswap', breakdown30d: { ethereum: { CoWSwap: 7 } } }
    for (const [answer, reason] of [
      [null, /HTTP 404/],
      [{ message: 'internal error' }, /protocols list/],
      [{ protocols: [] }, /lists no protocols/],
      [{ protocols: [{ name: 'CoWSwap' }] }, /without a slug/],
      [{ protocols: [null, valid] }, /without a slug/],
      [{ protocols: [valid, { name: 'Other', slug: 7 }] }, /without a slug/],
    ] as const) {
      await expect(prepare(answer)).rejects.toThrow(reason)
    }
  })

  it('fails the read of a row whose Ethereum breakdown is malformed, instead of dropping figures', async () => {
    for (const [breakdown30d, reason] of [
      ['oops', /not an object/],
      [['x'], /not an object/],
      [{ ethereum: 'oops' }, /not an object/],
      [{ ethereum: null }, /not an object/],
      [{ ethereum: [5] }, /not an object/],
      [{ ethereum: { CoWSwap: '123' } }, /not a non-negative number/],
      [{ ethereum: { CoWSwap: 1, Other: null } }, /not a non-negative number/],
      [{ ethereum: { CoWSwap: -1 } }, /not a non-negative number/],
    ] as const) {
      await expect(collectCow(cowWith(breakdown30d))).rejects.toThrow(reason)
    }
  })

  it('reads nothing for a row its mapping does not name', async () => {
    const { ctx, prepared } = await prepare()
    const before = ctx.requests.length
    const result = await adapter.collect({ protocol: uncovered, ctx, prepared: prepared as never })
    expect(result).toBeNull()
    expect(ctx.requests).toHaveLength(before)
  })

  it('maps the two seed aggregators without Ethereum TVL to their DefiLlama pages', () => {
    expect(mappingFile).toEqual({ cowswap: 'cowswap', zerox: '0x-aggregator' })
    expect(metric).toEqual({
      id: 'volume',
      name: 'DefiLlama · Ethereum aggregator volume, 30 days',
      homepage: 'https://defillama.com',
    })
  })
})
