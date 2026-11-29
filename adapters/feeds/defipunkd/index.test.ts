import { validateFeedData } from '@defi-dna/core'
import { fakeContext } from '@defi-dna/core/testing'
import { describe, expect, it } from 'vitest'
import aaveV3 from './fixtures/aave-v3.json' with { type: 'json' }
import crvusd from './fixtures/crvusd.json' with { type: 'json' }
import curveDex from './fixtures/curve-dex.json' with { type: 'json' }
import index from './fixtures/index.json' with { type: 'json' }
import adapter, { headlineOf, stateOf } from './index.ts'

/*
 * Real responses from 2026-10-17: `index.json` trimmed to five slugs, and the
 * detail files of `aave-v3` (a silver tier, every slice tentative),
 * `curve-dex` (silver, all tentative green) and `crvusd` (a wood tier with
 * partial and gray slices).
 */
const API = 'https://defipunkd.com/api/extension'
const INDEX = `${API}/index.json`
const responses = {
  [INDEX]: index,
  [`${API}/protocol/aave-v3.json`]: aaveV3,
  [`${API}/protocol/curve-dex.json`]: curveDex,
  [`${API}/protocol/crvusd.json`]: crvusd,
}
const mapping = {
  'aave-v3': ['aave-v3'],
  curve: ['curve-dex', 'crvusd'],
  'compound-v3': ['compound-v3'],
}
const row = (id: string, name = id) => ({ id, name, category: 'lending' })

describe('defipunkd adapter', () => {
  it('carries the five slices verbatim as the headline, with verdicts and the tier as a fact', async () => {
    const ctx = fakeContext(responses, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const result = await adapter.collect({ protocol: row('aave-v3', 'Aave v3'), ctx, prepared })

    expect(result).toMatchObject({
      value:
        'Control: orange · Ability to exit: red · Autonomy: orange · Open Access: orange · ' +
        'Verifiability: green (all tentative)',
      summary: aaveV3.about,
      url: 'https://defipunkd.com/protocol/aave-v3',
      note:
        'DeFiPunk’d files Aave v3 as Aave V3 ("aave-v3"). Grades cover the deployment on every ' +
        'chain it runs on, not Ethereum mainnet alone, and DeFiPunk’d publishes no date with them.',
    })
    // DeFiPunk’d publishes no date; our fetch time never stands in for one.
    expect(result?.updatedAt).toBeUndefined()
    expect(result?.details?.map((detail) => [detail.name, detail.value])).toEqual([
      ['Control', 'tentative orange'],
      ['Ability to exit', 'tentative red'],
      ['Autonomy', 'tentative orange'],
      ['Open Access', 'tentative orange'],
      ['Verifiability', 'tentative green'],
    ])
    expect(result?.details?.[0]?.description).toMatch(
      /^T1 upgrades reachable via ~5-day fast path — Assessed by 4 models — Choosing orange because /,
    )
    // The tier is review depth, not safety: a fact, never part of the headline.
    expect(result?.value).not.toContain('silver')
    expect(result?.blocks).toEqual([
      {
        type: 'facts',
        items: [
          { name: 'Tier', value: 'silver · Weak AI consensus on all dimensions' },
          { name: 'Category', value: 'Lending' },
          { name: 'Upgradeability', value: 'upgradeable' },
        ],
      },
      {
        type: 'table',
        title: 'Links',
        columns: [
          { key: 'what', label: 'Page', href: 'url' },
          { key: 'url', label: 'Address' },
        ],
        rows: [
          { what: 'Bug bounty', url: 'https://audits.sherlock.xyz/bug-bounties/300' },
          { what: 'Governance forum', url: 'https://governance.aave.com' },
          { what: 'Docs', url: 'https://aave.com/docs' },
        ],
      },
    ])
    expect(result?.extra).toBeUndefined()
    expect(validateFeedData({ ...result, status: 'ok', since: '2026-11-29' })).toBeNull()
    expect(ctx.requests).toEqual([INDEX, `${API}/protocol/aave-v3.json`])
  })

  it('shows every slug under one row separately, with partial and gray slices as published', async () => {
    const ctx = fakeContext(responses, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const result = await adapter.collect({ protocol: row('curve', 'Curve'), ctx, prepared })

    // Several slugs: grades only, in slice order, so the headline stays short.
    expect(result?.value).toBe(
      'Curve DEX — green, green, green, green, green (all tentative) · ' +
        'crvUSD — orange, unknown, orange, unknown, green (all tentative)',
    )
    expect(result?.details).toHaveLength(10)
    expect(result?.details?.[6]).toMatchObject({
      name: 'crvUSD · Ability to exit',
      value: 'tentative unknown (3/3 models submitted)',
    })
    // A partial slice's model count is in its value, not repeated in the description.
    expect(result?.details?.[6]?.description).not.toContain('Assessed by')
    expect(result?.summary).toMatch(/^Curve DEX is an automated market maker /)
    expect(result?.note).toContain(
      'DeFiPunk’d files Curve as Curve DEX ("curve-dex") and crvUSD ("crvusd"); each is graded ' +
        'separately and every one is shown, grades in the order Control, Ability to exit, ' +
        'Autonomy, Open Access, Verifiability.',
    )
    // Each deployment keeps its own blocks, titled with its own name.
    const titled = (name: string) =>
      result?.blocks?.find((block) => block.type === 'facts' && block.title === name)
    expect(titled('crvUSD')).toMatchObject({
      items: expect.arrayContaining([
        { name: 'Tier', value: 'wood · At least one model submission, no quorum yet' },
      ]),
    })
    expect(titled('Curve DEX')).toBeDefined()
    expect(
      result?.blocks?.filter((block) => block.type === 'table').map((block) => block.title),
    ).toEqual(expect.arrayContaining(['Links · Curve DEX']))
    expect(result?.blocks?.find((block) => block.type === 'text')).toEqual({
      type: 'text',
      title: 'Assessments read for this protocol',
      paragraphs: [
        'Curve DEX: https://defipunkd.com/protocol/curve-dex',
        'crvUSD: https://defipunkd.com/protocol/crvusd',
      ],
    })
    expect(validateFeedData({ ...result, status: 'ok', since: '2026-11-29' })).toBeNull()
  })

  it('reports a mapped slug the index does not list as a note, and an unmapped row as null', async () => {
    const ctx = fakeContext(responses, { mapping })
    const logs: string[] = []
    ctx.log = (message) => logs.push(message)
    const prepared = await adapter.prepare!(ctx)
    expect(logs).toEqual(['5 slugs listed', 'mapped but not listed: compound-v3'])

    const compound = await adapter.collect({ protocol: row('compound-v3'), ctx, prepared })
    expect(compound?.value).toBeUndefined()
    expect(compound).toEqual({
      url: 'https://defipunkd.com/protocol/compound-v3',
      note: 'DeFiPunk’d lists no assessment under "compound-v3".',
    })
    await expect(adapter.collect({ protocol: row('lido'), ctx, prepared })).resolves.toBeNull()
    // No detail read for either.
    expect(ctx.requests).toEqual([INDEX])
  })

  it('fails loudly when the source cannot be read, instead of reporting a gap', async () => {
    await expect(adapter.prepare!(fakeContext({ [INDEX]: {} }, { mapping }))).rejects.toThrow(
      'no `protocols` object',
    )
    const ctx = fakeContext({ ...responses, [`${API}/protocol/aave-v3.json`]: null }, { mapping })
    const prepared = await adapter.prepare!(ctx)
    await expect(adapter.collect({ protocol: row('aave-v3'), ctx, prepared })).rejects.toThrow(
      'HTTP 404',
    )
  })

  it('says tentative once in the headline, and counts the slices it applies to', () => {
    const slice = { id: 'control', label: 'Control', tentative: false, partial: false }
    expect(
      headlineOf([
        { ...slice, grade: 'green' },
        { ...slice, id: 'autonomy', label: 'Autonomy', grade: 'red', tentative: true },
        { ...slice, id: 'open-access', label: 'Open Access', grade: 'gray', partial: true },
      ]),
    ).toBe('Control: green · Autonomy: red · Open Access: unknown (2 tentative)')
    expect(headlineOf([{ ...slice, grade: 'green' }])).toBe('Control: green')
  })

  it("words a slice's state the way DeFiPunk’d titles it", () => {
    const slice = { id: 'control', label: 'Control', tentative: false, partial: false }
    expect(stateOf({ ...slice, grade: 'green' })).toBe('green')
    expect(stateOf({ ...slice, grade: 'gray' })).toBe('unknown')
    expect(stateOf({ ...slice, grade: 'red', tentative: true })).toBe('tentative red')
    expect(stateOf({ ...slice, grade: 'orange', partial: true, modelsCount: 1 })).toBe(
      'tentative orange (1/3 models submitted)',
    )
    // The index carries no model count.
    expect(stateOf({ ...slice, grade: 'orange', partial: true })).toBe('tentative orange')
  })
})
