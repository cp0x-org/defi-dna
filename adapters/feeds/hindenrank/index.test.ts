import { validateFeedData } from '@defi-dna/core'
import { fakeContext } from '@defi-dna/core/testing'
import { describe, expect, it } from 'vitest'
import protocols from './fixtures/protocols.json' with { type: 'json' }
import adapter, { verdictOf } from './index.ts'

/*
 * The real listing of 2026-12-06, trimmed to five profiles: Aave V3 (grade C),
 * Curve Finance and Curve Llamalend (one row, two profiles), Lido, and `euler`,
 * which no row maps.
 */
const LISTING = 'https://hindenrank.com/api/v1/protocols?limit=0'
const responses = { [LISTING]: protocols }
const mapping = {
  'aave-v3': ['aave-v3'],
  curve: ['curve-finance', 'curve-llamalend'],
  lido: ['lido'],
  spark: ['sparklend'],
}
const row = (id: string, name = id) => ({ id, name, category: 'lending' })
const aave = protocols.data.find((entry) => entry.slug === 'aave-v3')!

describe('hindenrank adapter', () => {
  it('carries the grade and score as published, the breakdown in the methodology’s order, the date and the link', async () => {
    const ctx = fakeContext(responses, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const result = await adapter.collect({ protocol: row('aave-v3', 'Aave v3'), ctx, prepared })

    expect(result).toMatchObject({
      value: 'C 49/100',
      summary: aave.verdict,
      updatedAt: '2026-04-30',
      url: 'https://hindenrank.com/protocol/aave-v3',
      note:
        'Hindenrank files Aave v3 as Aave V3 ("aave-v3"), last scanned 2026-04-30. Its score runs ' +
        '0–100 with 0 the lowest risk, and the grade covers the protocol on every chain it runs on, ' +
        'not Ethereum mainnet alone.',
    })
    // Six published dimensions with their ranges first, the two the API adds without one last.
    expect(result?.details?.map((detail) => [detail.name, detail.value])).toEqual([
      ['Mechanism novelty', '0/20'],
      ['Interaction severity', '14/25'],
      ['Oracle surface area', '5/15'],
      ['Documentation gaps', '1/15'],
      ['Track record', '10/15'],
      ['Scale exposure', '9/10'],
      ['Regulatory risk', '5'],
      ['Protocol vitality', '5'],
    ])
    expect(result?.blocks?.map((block) => [block.type, block.title])).toEqual([
      ['findings', 'Top risks'],
      ['findings', 'Risks for depositors'],
      ['facts', undefined],
      ['text', 'In Hindenrank’s words'],
    ])
    const risks = result?.blocks?.[0]
    expect(risks?.type === 'findings' && risks.items.map((item) => item.title)).toEqual(
      aave.topRisks,
    )
    const facts = result?.blocks?.[2]
    expect(facts?.type === 'facts' && facts.items).toEqual([
      {
        name: 'Value grade',
        value: 'B+ 79/100',
        description:
          'Hindenrank’s separate investment reading of the protocol. It is not part of the risk grade.',
      },
      { name: 'Sector', value: 'Lending' },
      { name: 'Mechanisms analysed', value: '10' },
      { name: 'Interactions flagged', value: '7 · 1 critical, 1 high' },
      { name: 'Novelty signals', value: '0' },
    ])
    const about = result?.blocks?.[3]
    expect(about?.type === 'text' && about.paragraphs[0]).toMatch(
      /^Aave is the largest lending protocol/,
    )
    // The value grade is Hindenrank's investment reading, never the headline.
    expect(result?.value).not.toContain('B+')
    expect(validateFeedData({ ...result, status: 'ok', since: '2026-12-06' })).toBeNull()
    expect(ctx.requests).toEqual([LISTING])
  })

  it('takes the first profile of a row as the headline and lists the others beside it, never combined', async () => {
    const ctx = fakeContext(responses, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const result = await adapter.collect({ protocol: row('curve', 'Curve'), ctx, prepared })

    expect(result?.value).toBe('B 27/100')
    expect(result?.updatedAt).toBe('2026-03-14')
    expect(result?.url).toBe('https://hindenrank.com/protocol/curve-finance')
    expect(result?.note).toContain(
      'Also graded, shown separately: Curve Llamalend ("curve-llamalend").',
    )
    expect(result?.blocks?.[0]).toEqual({
      type: 'facts',
      title: 'Other profiles of this row',
      note: 'Each grade is Hindenrank’s own for that profile; none is combined with the headline.',
      items: [
        {
          name: 'Curve Llamalend',
          value: 'B- 34/100 · 2026-03-03',
          description: 'https://hindenrank.com/protocol/curve-llamalend',
        },
      ],
    })
    expect(validateFeedData({ ...result, status: 'ok', since: '2026-12-06' })).toBeNull()
    // One listing read serves every row.
    expect(ctx.requests).toEqual([LISTING])
  })

  it('reports a mapped slug the listing lacks as a note, and an unmapped row as null', async () => {
    const ctx = fakeContext(responses, { mapping })
    const logs: string[] = []
    ctx.log = (message) => logs.push(message)
    const prepared = await adapter.prepare!(ctx)
    expect(logs).toEqual(['5 protocols graded', 'mapped but not listed: sparklend'])

    const spark = await adapter.collect({ protocol: row('spark', 'Spark'), ctx, prepared })
    expect(spark).toEqual({
      url: 'https://hindenrank.com/protocol/sparklend',
      note: 'Hindenrank lists no protocol under "sparklend".',
    })
    await expect(adapter.collect({ protocol: row('euler'), ctx, prepared })).resolves.toBeNull()
  })

  it('refuses a listing without a data array', async () => {
    const ctx = fakeContext({ [LISTING]: { error: 'rate limited' } }, { mapping })
    await expect(adapter.prepare!(ctx)).rejects.toThrow('no `data` array')
  })

  it('words a verdict as grade then score out of 100', () => {
    expect(verdictOf({ slug: 'lido', name: 'Lido', grade: 'B', rawScore: 24 })).toBe('B 24/100')
  })
})
