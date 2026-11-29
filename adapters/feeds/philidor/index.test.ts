import { validateFeedData } from '@defi-dna/core'
import { fakeContext } from '@defi-dna/core/testing'
import { describe, expect, it } from 'vitest'
import morpho from './fixtures/vaults-morpho.json' with { type: 'json' }
import spark from './fixtures/vaults-spark.json' with { type: 'json' }
import adapter from './index.ts'

const page = (protocol: string) =>
  `https://api.philidor.io/v1/vaults?protocol=${protocol}&chain=Ethereum&limit=100&page=1&sortBy=tvl_usd&sortOrder=desc`

const mapping = { 'morpho-vaults': ['morpho:v1', 'morpho:v2'], spark: ['spark'] }

describe('philidor', () => {
  it('lists vaults once per run, then counts only the versions a row maps to', async () => {
    const ctx = fakeContext({ [page('morpho')]: morpho, [page('spark')]: spark }, { mapping })
    const prepared = await adapter.prepare!(ctx)
    expect(ctx.requests).toEqual([page('morpho'), page('spark')])

    const result = await adapter.collect({
      protocol: { id: 'morpho-vaults', name: 'Morpho Vaults', category: 'yield' },
      ctx,
      prepared,
    })
    expect(result).toMatchObject({
      value: '3 vaults rated',
      updatedAt: '2026-10-01',
      url: 'https://analytics.philidor.io/protocols/morpho',
    })
    // Largest by TVL first, verdict as published.
    expect(result?.details?.map((detail) => [detail.name, detail.value])).toEqual([
      ['Sentora RLUSD Main', 'Core 7.80'],
      ['Steakhouse USDT', 'Prime 8.84'],
      ['Steakhouse USDC', 'Core 7.90'],
    ])
    expect(result?.extra).toBeUndefined()
    expect(result?.blocks?.map((block) => block.type)).toEqual(['facts', 'table'])
    expect(result?.blocks?.[0]).toMatchObject({
      items: expect.arrayContaining([{ name: 'Versions', value: 'v1, v2' }]),
    })
    const table = result?.blocks?.find((block) => block.type === 'table')
    expect(table).toMatchObject({ title: 'Vaults (3)' })
    expect(table?.type === 'table' && table.rows[0]).toMatchObject({
      name: 'Sentora RLUSD Main',
      version: 'v2',
      curator: 'Sentora',
      tier: 'Core',
      tvl: 421154651,
    })
    expect(validateFeedData({ ...result, status: 'ok', since: '2026-11-29' })).toBeNull()
    expect(ctx.requests).toHaveLength(2) // the per-protocol pass touches no network
  })

  it('puts each vault’s score in a bar column on Philidor’s own 0–10 scale', async () => {
    const ctx = fakeContext({ [page('morpho')]: morpho, [page('spark')]: spark }, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const result = await adapter.collect({
      protocol: { id: 'morpho-vaults', name: 'Morpho Vaults', category: 'yield' },
      ctx,
      prepared,
    })
    const table = result?.blocks?.find((block) => block.type === 'table')
    expect(
      table?.type === 'table' && table.columns.find((column) => column.key === 'score'),
    ).toEqual({ key: 'score', label: 'Score', format: 'bar', max: 10 })
    expect(table?.note).toContain('out of 10')
    // Largest TVL first, as listed; tier and score are the published values.
    expect(
      table?.type === 'table' && table.rows.map((row) => [row.name, row.tier, row.score]),
    ).toEqual([
      ['Sentora RLUSD Main', 'Core', 7.8],
      ['Steakhouse USDT', 'Prime', 8.84],
      ['Steakhouse USDC', 'Core', 7.9],
    ])
    expect(table?.type === 'table' && table.rows[0]?.url).toMatch(
      /^https:\/\/analytics\.philidor\.io\/vault\/ethereum\/0x/,
    )
  })

  it('leaves shut-down vaults out of the count and says so', async () => {
    const ctx = fakeContext({ [page('morpho')]: morpho, [page('spark')]: spark }, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const result = await adapter.collect({
      protocol: { id: 'spark', name: 'Spark', category: 'lending' },
      ctx,
      prepared,
    })
    expect(result?.value).toBe('1 vaults rated')
    expect(result?.note).toContain('1 shut-down vault(s) left out')
    expect(result?.blocks?.[0]).toMatchObject({
      items: expect.arrayContaining([{ name: 'Vaults shut down', value: '1' }]),
    })
  })
})
