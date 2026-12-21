import { fakeContext } from '@defi-dna/core/testing'
import { describe, expect, it } from 'vitest'
import listing from './fixtures/defidna.json' with { type: 'json' }
import adapter, { EXPORT, assess } from './index.ts'

/*
 * Foreshock's partner export of 2026-12-15, trimmed to four readings: Aave V3
 * (Moderate), Curve DEX and Yearn Finance (Elevated, filed under slugs that
 * differ from our ids) and 0x.
 */
const responses = { [EXPORT]: listing }
const mapping = {
  'aave-v3': ['aave-v3'],
  curve: ['curve-dex'],
  yearn: ['yearn-finance'],
  pendle: ['pendle-v2'],
}
const row = (id: string, name: string) => ({ id, name, category: 'dex' })

describe('foreshock adapter', () => {
  it('carries the score and band verbatim, the reading date and the library page', async () => {
    const ctx = fakeContext(responses, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const result = await adapter.collect({ protocol: row('curve', 'Curve'), ctx, prepared })

    expect(result).toEqual({
      value: '51.8 · Elevated',
      updatedAt: '2026-09-06',
      url: 'https://foreshock.tech/library/curve-dex',
      note:
        'Foreshock files Curve as “Curve DEX” and scores the protocol as a whole, not one deployment. ' +
        'In Foreshock’s words, each reading “is fixed at the date beside it”.',
      blocks: [
        {
          type: 'facts',
          items: [
            { name: 'Band', value: 'Elevated' },
            { name: 'Scale', value: '0-100, higher is riskier' },
            { name: 'Reading date', value: '2026-09-06' },
            { name: 'Filed under', value: 'Curve DEX (curve-dex)' },
          ],
        },
      ],
    })
    expect(ctx.requests).toEqual([EXPORT])
  })

  it('keeps a decimal score as published', async () => {
    const ctx = fakeContext(responses, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const result = await adapter.collect({ protocol: row('aave-v3', 'Aave v3'), ctx, prepared })
    expect(result).toMatchObject({ value: '40.8 · Moderate', updatedAt: '2026-09-24' })
  })

  it('says so when a mapped slug is missing from the export', async () => {
    const ctx = fakeContext(responses, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const result = await adapter.collect({ protocol: row('pendle', 'Pendle'), ctx, prepared })
    expect(result).toEqual({
      url: 'https://foreshock.tech/library/pendle-v2',
      note: 'Foreshock’s export carries no reading for Pendle (“pendle-v2”) this run.',
    })
  })

  it('returns null for a protocol with no mapping', async () => {
    const ctx = fakeContext(responses, { mapping })
    const prepared = await adapter.prepare!(ctx)
    expect(
      await adapter.collect({ protocol: row('morpho-vaults', 'Morpho Vaults'), ctx, prepared }),
    ).toBeNull()
  })

  it('throws when the export has no protocol list, so the previous values are kept', async () => {
    const ctx = fakeContext({ [EXPORT]: { source: 'Foreshock' } }, { mapping })
    await expect(adapter.prepare!(ctx)).rejects.toThrow(/protocols/)
  })

  it('reads the slug from a url that carries a referral query, and keeps the url as published', async () => {
    const url = 'https://foreshock.tech/library/curve-dex?src=defidna&utm_source=defidna'
    const tagged = {
      ...listing,
      protocols: listing.protocols.map((reading) => ({
        ...reading,
        url: `${reading.url}?src=defidna&utm_source=defidna`,
      })),
    }
    const ctx = fakeContext({ [EXPORT]: tagged }, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const result = await adapter.collect({ protocol: row('curve', 'Curve'), ctx, prepared })
    expect(result).toMatchObject({ value: '51.8 · Elevated', url })
  })

  it('throws when no reading matches the mapping, so the previous values are kept', async () => {
    const moved = {
      ...listing,
      protocols: listing.protocols.map((reading) => ({
        ...reading,
        url: reading.url.replace('/library/', '/protocols/'),
      })),
    }
    const ctx = fakeContext({ [EXPORT]: moved }, { mapping })
    await expect(adapter.prepare!(ctx)).rejects.toThrow(/none of the 4 readings/)
  })

  it('stores no value and no date where the export carries none', () => {
    expect(
      assess('aave-v3', 'Aave v3', {
        name: 'Aave V3',
        url: 'https://foreshock.tech/library/aave-v3',
      }),
    ).toEqual({
      url: 'https://foreshock.tech/library/aave-v3',
      note: 'Foreshock lists Aave V3 with no score.',
    })
  })
})
