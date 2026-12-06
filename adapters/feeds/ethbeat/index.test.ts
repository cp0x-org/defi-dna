import { readFileSync } from 'node:fs'
import { validateFeedData } from '@defi-dna/core'
import { fakeContext } from '@defi-dna/core/testing'
import { describe, expect, it } from 'vitest'
import adapter, { cellOf, entriesOf, headlineOf } from './index.ts'

/*
 * The liquid staking page of 2026-12-06, reduced to its `ssr-data` block with
 * three of the thirteen rows: Lido and Rocket Pool (reviewed) and Stader
 * (tracked, not reviewed). Every value is as ETHBEAT published it.
 */
const PAGE = 'https://ethbeat.org/defi/liquid-staking'
const page = readFileSync(new URL('./fixtures/liquid-staking.html', import.meta.url), 'utf8')
const responses = { [PAGE]: page }
const mapping = { lido: ['lido'], rocketpool: ['rocketpool'], mellow: ['stader'], yearn: ['yearn'] }
const row = (id: string, name = id) => ({ id, name, category: 'liquid-staking' })

describe('ethbeat adapter', () => {
  it('carries the six cells verbatim as the headline, each with ETHBEAT’s sentiment behind it', async () => {
    const ctx = fakeContext(responses, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const result = await adapter.collect({ protocol: row('lido', 'Lido'), ctx, prepared })

    expect(result).toMatchObject({
      value:
        'Minting: Permissionless · Node operators: Hybrid · Backing: Protocol vault · ' +
        'Oracle: 5 of 9 · Exit: Oracle-gated · Upgrades: Lido DAO',
      url: 'https://ethbeat.org/defi/projects/lido',
      note:
        'ETHBEAT files Lido as Lido ("lido") on its liquid staking risk comparison. The six cells are ' +
        'its readings of the Ethereum mainnet protocol, each with ETHBEAT’s own sentiment; it ' +
        'publishes no review date with them.',
    })
    expect(result?.summary).toMatch(/^Lido is Ethereum’s largest liquid staking protocol\./)
    // ETHBEAT prints no review date; our fetch time never stands in for one.
    expect(result?.updatedAt).toBeUndefined()
    expect(result?.details?.map((detail) => [detail.name, detail.value])).toEqual([
      ['Minting', 'Permissionless · gated by DSM 4/6 · good'],
      ['Node operators', 'Hybrid · no bond; CSM bonded · neutral'],
      ['Backing', 'Protocol vault · creds: protocol · good'],
      ['Oracle', '5 of 9 · daily · ≤0.075% · warning'],
      ['Exit', 'Oracle-gated · daily batches · pausable · warning'],
      ['Upgrades', 'Lido DAO · 4d min · stETH veto · neutral'],
    ])
    expect(result?.details?.[3]?.description).toMatch(
      /^A 5-of-9 oracle committee reports balances daily/,
    )
    expect(result?.blocks).toEqual([
      {
        type: 'facts',
        items: [
          { name: 'TVL', value: '$13.96B', description: 'As ETHBEAT reads it.' },
          { name: 'Share of staked ETH', value: '21.74%', description: 'As of 2026-12-05.' },
          { name: 'Rate-implied yield', value: '2.54%', description: 'As of 2026-12-06.' },
          { name: 'Tokens', value: 'stETH, wstETH' },
        ],
      },
    ])
    expect(validateFeedData({ ...result, status: 'ok', since: '2026-12-06' })).toBeNull()
    expect(ctx.requests).toEqual([PAGE])
  })

  it('keeps a cell’s caveat with the cell, after ETHBEAT’s main reading of it', async () => {
    const ctx = fakeContext(responses, { mapping })
    const prepared = await adapter.prepare!(ctx)
    const result = await adapter.collect({
      protocol: row('rocketpool', 'Rocket Pool'),
      ctx,
      prepared,
    })

    expect(result?.value).toBe(
      'Minting: Permissionless · Node operators: Permissionless · Backing: Minipools · ' +
        'Oracle: 5 of 8 · Exit: Burn from buffer · Upgrades: Oracle DAO (5/8)',
    )
    const exit = result?.details?.find((detail) => detail.name === 'Exit')
    expect(exit?.value).toBe('Burn from buffer · instant · no pause · good')
    expect(exit?.description).toContain(
      'Caveat (warning): Pays only from the liquid buffer and reverts when it is empty; there is no forced validator exit.',
    )
    expect(validateFeedData({ ...result, status: 'ok', since: '2026-12-06' })).toBeNull()
  })

  it('reports a tracked but unreviewed protocol as a note, an unlisted slug as a note, and an unmapped row as null', async () => {
    const ctx = fakeContext(responses, { mapping })
    const logs: string[] = []
    ctx.log = (message) => logs.push(message)
    const prepared = await adapter.prepare!(ctx)
    expect(logs).toEqual(['3 protocols listed, 2 reviewed', 'mapped but not listed: yearn'])

    const stader = await adapter.collect({ protocol: row('mellow', 'Mellow'), ctx, prepared })
    expect(stader).toEqual({
      url: 'https://ethbeat.org/defi/projects/stader',
      note: 'ETHBEAT lists Stader ("stader") on its liquid staking page but has not reviewed it: no risk cells are published.',
    })
    const yearn = await adapter.collect({ protocol: row('yearn', 'Yearn'), ctx, prepared })
    expect(yearn).toEqual({
      url: PAGE,
      note: 'ETHBEAT lists no liquid staking protocol under "yearn".',
    })
    await expect(adapter.collect({ protocol: row('spark'), ctx, prepared })).resolves.toBeNull()
  })

  it('refuses a page without the data block, so a redesign shows as an error and keeps the previous cells', () => {
    expect(() => entriesOf('<html><body>Liquid staking</body></html>')).toThrow('no ssr-data block')
    expect(() =>
      entriesOf('<script type="application/json" id="ssr-data">{"props":{}}</script>'),
    ).toThrow('no `props.entries` array')
  })

  it('words a cell as value, second line and sentiment, and a headline as the six values', () => {
    const cell = { value: '5 of 8', secondLine: 'daily · ≤2%', sentiment: 'warning' }
    expect(cellOf(cell)).toBe('5 of 8 · daily · ≤2% · warning')
    expect(cellOf({ value: 'Permissionless', sentiment: 'good' })).toBe('Permissionless · good')
    const risks = {
      minting: cell,
      operators: cell,
      backing: cell,
      oracle: cell,
      exit: cell,
      upgrades: cell,
    }
    expect(headlineOf(risks)).toBe(
      'Minting: 5 of 8 · Node operators: 5 of 8 · Backing: 5 of 8 · Oracle: 5 of 8 · Exit: 5 of 8 · Upgrades: 5 of 8',
    )
  })
})
