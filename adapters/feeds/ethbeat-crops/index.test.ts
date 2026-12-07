import { validateFeedData } from '@defi-dna/core'
import { fakeContext } from '@defi-dna/core/testing'
import { describe, expect, it } from 'vitest'
import listing from './fixtures/projects.json' with { type: 'json' }
import adapter, { headlineOf, ratingOf } from './index.ts'

/*
 * The CROPS listing of 2026-12-07, trimmed to three projects: Uniswap V2 and V3
 * (reviewed, in the garden, attested 2026-11-18) and Aztec Network v6, which
 * carries a `bad` and a `warning` rating and no attestation.
 */
const LISTING = 'https://api.ethbeat.org/v1/crops/projects.json'
const responses = { [LISTING]: listing }
const mapping = {
  'uniswap-v2': ['uniswapv2'],
  'uniswap-v3': ['uniswapv3'],
  'uniswap-v4': ['uniswapv4'],
  lido: ['aztecnetworkv6'],
}
const row = (id: string, name = id) => ({ id, name, category: 'dex' })
const v3 = listing.projects.find((project) => project.id === 'uniswapv3')!

describe('ethbeat-crops adapter', () => {
  it('carries the four ratings verbatim, the attestation date and the project page', async () => {
    const ctx = fakeContext(responses, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const result = await adapter.collect({
      protocol: row('uniswap-v3', 'Uniswap v3'),
      ctx,
      prepared,
    })

    expect(result).toMatchObject({
      value:
        'Censorship resistance: good · Open source: good · Privacy: neutral · fullyTransparent · Security: good',
      updatedAt: '2026-11-18',
      url: 'https://ethbeat.org/defi/projects/uniswapv3',
      note:
        'ETHBEAT files Uniswap v3 as Uniswap V3 ("uniswapv3") in its CROPS reviews, attested onchain 2026-11-18. ' +
        'Each property carries ETHBEAT’s own rating; ETHBEAT says a review “is not a certification, an audit, or an endorsement”.',
    })
    expect(result?.details?.map((detail) => [detail.name, detail.value])).toEqual([
      ['Censorship resistance', 'good'],
      ['Open source', 'good'],
      ['Privacy', 'neutral · fullyTransparent'],
      ['Security', 'good'],
    ])
    expect(result?.blocks?.map((block) => [block.type, block.title])).toEqual([
      ['findings', 'Censorship resistance: good'],
      ['findings', 'Open source: good'],
      ['findings', 'Privacy: neutral · fullyTransparent'],
      ['findings', 'Security: good'],
      ['facts', undefined],
    ])
    // Every point ETHBEAT lists, tagged with the list it came from, nothing reworded.
    const security = result?.blocks?.[3]
    expect(
      security?.type === 'findings' && security.items.map((item) => [item.category, item.title]),
    ).toEqual([
      ...v3.crops.security.points.map((text) => ['holds', text]),
      ...v3.crops.security.additionalConsiderations.map((text) => [
        'additional consideration',
        text,
      ]),
      ...v3.crops.security.notReviewed.map((text) => ['not reviewed', text]),
    ])
    const facts = result?.blocks?.[4]
    expect(facts?.type === 'facts' && facts.items).toEqual([
      {
        name: 'Attested onchain',
        value: 'Reviewed 2026-11-18, revision 3',
        description:
          'EAS attestation on Ethereum: https://easscan.org/attestation/view/0x808b5bfbe19e95e561d715c726db77ff29a4c2bddd66bdfb119dc3cf8900e10e',
      },
      {
        name: 'In the CROPS garden',
        value: 'yes',
        description: 'ETHBEAT’s curated list of reviewed projects with no property rated bad.',
      },
      {
        name: 'License',
        value: 'GPL-2.0',
        description:
          'GNU General Public License version 2 — https://opensource.org/license/gpl-2-0',
      },
    ])
    expect(validateFeedData({ ...result, status: 'ok', since: '2026-12-07' })).toBeNull()
    expect(ctx.requests).toEqual([LISTING])
  })

  it('keeps a bad or warning rating as ETHBEAT’s word, and omits the date when there is no attestation', async () => {
    const ctx = fakeContext(responses, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const result = await adapter.collect({ protocol: row('lido', 'Lido'), ctx, prepared })

    expect(result?.value).toBe(
      'Censorship resistance: warning · Open source: good · Privacy: good · Security: bad',
    )
    expect(result?.updatedAt).toBeUndefined()
    expect(result?.note).toBe(
      'ETHBEAT files Lido as Aztec Network v6 ("aztecnetworkv6") in its CROPS reviews. ' +
        'Each property carries ETHBEAT’s own rating; ETHBEAT says a review “is not a certification, an audit, or an endorsement”.',
    )
    const facts = result?.blocks?.at(-1)
    expect(facts?.type === 'facts' && facts.items.map((item) => [item.name, item.value])).toEqual([
      ['In the CROPS garden', 'no'],
      ['License', 'Apache-2.0'],
    ])
    expect(validateFeedData({ ...result, status: 'ok', since: '2026-12-07' })).toBeNull()
  })

  it('reports a mapped project the listing lacks as not reviewed, and an unmapped row as null', async () => {
    const ctx = fakeContext(responses, { mapping })
    const logs: string[] = []
    ctx.log = (message) => logs.push(message)
    const prepared = await adapter.prepare!(ctx)
    expect(logs).toEqual(['3 projects reviewed', 'mapped but not reviewed: uniswapv4'])

    await expect(adapter.collect({ protocol: row('uniswap-v4'), ctx, prepared })).resolves.toEqual({
      url: 'https://ethbeat.org/crops',
      note: 'ETHBEAT has not reviewed "uniswapv4" under CROPS.',
    })
    await expect(adapter.collect({ protocol: row('curve'), ctx, prepared })).resolves.toBeNull()
  })

  it('refuses a listing without projects', async () => {
    const ctx = fakeContext({ [LISTING]: { generatedAt: 1 } }, { mapping })
    await expect(adapter.prepare!(ctx)).rejects.toThrow('no `projects` array')
  })

  it('words a rating as the sentiment, with the status only when it is not a plain review', () => {
    expect(ratingOf({ sentiment: 'good', status: 'reviewed' })).toBe('good')
    expect(ratingOf({ sentiment: 'neutral', status: 'notReviewed' })).toBe('neutral · notReviewed')
    const property = { sentiment: 'warning', status: 'reviewed' }
    expect(
      headlineOf({
        censorshipResistance: property,
        openSource: property,
        privacy: property,
        security: property,
      }),
    ).toBe(
      'Censorship resistance: warning · Open source: warning · Privacy: warning · Security: warning',
    )
  })
})
