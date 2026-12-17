import { fakeContext } from '@defi-dna/core/testing'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import aave from './fixtures/aave.json' with { type: 'json' }
import balancer from './fixtures/balancer.json' with { type: 'json' }
import page1 from './fixtures/protocols-page1.json' with { type: 'json' }
import page2 from './fixtures/protocols-page2.json' with { type: 'json' }
import adapter, { assess, detailUrl, listingUrl } from './index.ts'

/*
 * DeFi Sentinel's Partner API on 2026-12-15: the listing trimmed to four
 * protocols over two pages, and the detail of Aave (AAA) and Balancer (A),
 * trimmed to the fields the adapter reads.
 */
const responses = {
  [listingUrl(1)]: page1,
  [listingUrl(2)]: page2,
  [detailUrl('aave')]: aave,
  [detailUrl('balancer')]: balancer,
}
const mapping = {
  'aave-v3': ['aave'],
  'aave-v4': ['aave'],
  'balancer-v2': ['balancer'],
  gearbox: ['gearbox'],
}
const row = (id: string, name: string) => ({ id, name, category: 'lending' })

describe('defisentinel adapter', () => {
  beforeEach(() => vi.stubEnv('DEFISENTINEL_API_KEY', 'test'))
  afterEach(() => vi.unstubAllEnvs())

  it('carries the grade and score verbatim, the last update and the protocol page', async () => {
    const ctx = fakeContext(responses, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const result = await adapter.collect({
      protocol: { ...row('aave-v3', 'Aave v3'), group: 'Aave' },
      ctx,
      prepared,
    })

    expect(result).toEqual({
      value: 'AAA · 97/100',
      details: [
        {
          name: 'Active risk alerts',
          value: '2 · high 0 · medium 1 · low 1',
          description: expect.stringContaining('alert text is not public'),
        },
        { name: 'Audit status', value: 'Audited' },
        { name: 'Badges', value: 'Audited · Verified · Blue Chip' },
        { name: 'Rated', value: '2026-04-29' },
      ],
      updatedAt: '2026-09-16',
      url: 'https://defisentinel.org/protocols/aave',
      note:
        'DeFi Sentinel rates Aave across 15 chains, including Ethereum. The rating is not specific to Aave v3. ' +
        'Its five field scores are on the protocol page; the API does not publish them.',
      blocks: [
        {
          type: 'facts',
          items: [
            { name: 'Filed under', value: 'Aave (aave)' },
            {
              name: 'Covers (DefiLlama ids)',
              value: 'aave-v2, aave-v3, aave-v4, aave-horizon-rwa, aave-v1',
            },
            { name: 'Chains', value: expect.stringMatching(/^Ethereum, Arbitrum, /) },
            { name: 'Last updated', value: '2026-09-16' },
          ],
        },
        {
          type: 'table',
          title: 'Products (3)',
          note: 'Each product’s risk level as DeFi Sentinel publishes it.',
          columns: [
            { key: 'name', label: 'Product' },
            { key: 'type', label: 'Type' },
            { key: 'risk', label: 'Risk level' },
          ],
          rows: [
            { name: 'Aave V3 Lending Markets', type: 'Lending', risk: 'Low' },
            { name: 'Safety Module Staking (stkAAVE / stkGHO)', type: 'Staking', risk: 'Medium' },
            { name: 'GHO Stablecoin', type: 'Stablecoin', risk: 'Low' },
          ],
        },
      ],
    })
    // Both pages of the listing, then the detail; the key goes only in a header.
    expect(ctx.requests).toEqual([listingUrl(1), listingUrl(2), detailUrl('aave')])
  })

  it('does not contrast a protocol with itself or assume Ethereum coverage', () => {
    const single = assess('aave', 'Aave', { ...aave, chains: ['Arbitrum'] })
    expect(single.note).toContain('DeFi Sentinel rates Aave on Arbitrum. Ethereum is not listed.')
    const multiple = assess('aave', 'Aave', aave)
    expect(multiple.note).toContain(
      'DeFi Sentinel rates Aave across 15 chains, including Ethereum.',
    )
  })

  it('reads a protocol from the second page of the listing', async () => {
    const ctx = fakeContext(responses, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const result = await adapter.collect({
      protocol: row('balancer-v2', 'Balancer v2'),
      ctx,
      prepared,
    })
    expect(result).toMatchObject({ value: 'A · 78/100', updatedAt: '2026-10-13' })
  })

  it('says so when a mapped slug is not in the listing, without asking for it', async () => {
    const ctx = fakeContext(responses, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const result = await adapter.collect({ protocol: row('gearbox', 'Gearbox'), ctx, prepared })
    expect(result).toEqual({
      url: 'https://defisentinel.org/protocols/gearbox',
      note: 'DeFi Sentinel’s listing carries no rating for Gearbox (“gearbox”) this run.',
    })
    expect(ctx.requests).not.toContain(detailUrl('gearbox'))
  })

  it('returns null for a protocol with no mapping', async () => {
    const ctx = fakeContext(responses, { mapping })
    const prepared = await adapter.prepare!(ctx)
    expect(await adapter.collect({ protocol: row('lido', 'Lido'), ctx, prepared })).toBeNull()
  })

  it('throws when the listing has no data, so the previous values are kept', async () => {
    const ctx = fakeContext({ [listingUrl(1)]: { error: 'oops' } }, { mapping })
    await expect(adapter.prepare!(ctx)).rejects.toThrow(/data/)
  })

  it('stores no value where the detail carries no rating', () => {
    expect(assess('aave', 'Aave v3', { slug: 'aave', name: 'Aave' })).toEqual({
      url: 'https://defisentinel.org/protocols/aave',
      note: 'DeFi Sentinel lists Aave with no rating.',
    })
  })
})
