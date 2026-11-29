import { validateFeedData } from '@defi-dna/core'
import { fakeContext } from '@defi-dna/core/testing'
import { describe, expect, it } from 'vitest'
import adapter, { assess, assessReview, countsOf, findingsOf, headlineOf } from './index.ts'

/*
 * Shaped like Lido's compiled review: a governance contract and a multisig that
 * can reach the funds, keys that cannot, one external dependency, and
 * mitigations on some of the functions that touch funds.
 */
const reach = { fundsAtRisk: true, fundsUsd: 115_419_399.8 }
const sample = {
  project: 'lido',
  publishedAt: '2025-06-19T00:00:00.000Z',
  lastModified: '2025-06-19T12:00:00.000Z',
  compiledAt: '2026-09-30T13:36:34.000Z',
  metadata: {
    protocolName: 'Lido',
    protocolSlug: 'lido',
    chain: 'Ethereum',
    description: 'Lido is a liquid-staking protocol.\n\nMore detail follows.',
  },
  totals: {
    contractCount: 256,
    permissionedFunctionCount: 498,
    adminCount: 20,
    dependencyCount: 1,
    totalCapitalAtRisk: 115_541_322.47,
    totalTokenValueAtRisk: 26_662_225_806.76,
    coverage: 100,
  },
  admins: [
    {
      name: 'Deposit Guardian EOA',
      adminType: 'EOA',
      isGovernance: false,
      totalReachableCapital: 0,
      description: 'Can pause deposits.',
      functions: [{ directFundsUsd: 0, reachableContracts: [] }],
    },
    {
      name: 'Lido DAO Agent',
      adminType: 'Contract',
      isGovernance: true,
      totalReachableCapital: 115_541_322.47,
      description: 'The execution endpoint of Lido DAO governance.',
      functions: [
        {
          directFundsUsd: 0,
          reachableContracts: [reach],
          mitigations: [
            { type: 'delay', delaySeconds: 259_200 },
            { type: 'other', description: 'bounded pause authority' },
          ],
        },
        { directFundsUsd: 1_000, reachableContracts: [] },
      ],
    },
    {
      name: 'Emergency Execution 5/7 Multisig',
      adminType: 'Multisig',
      isGovernance: false,
      totalReachableCapital: 115_419_399.8,
      description: 'Executes in emergency mode.',
      functions: [
        {
          directFundsUsd: 0,
          reachableContracts: [reach],
          mitigations: [{ type: 'delay', delaySeconds: 86_400 }],
        },
      ],
    },
  ],
  contracts: [
    { isExternal: false, proxyType: 'EIP1967 proxy' },
    { isExternal: false, proxyType: 'immutable' },
    { isExternal: true, proxyType: 'immutable' },
  ],
  dependencies: [{ entity: 'Ethereum Deposit Contract', functions: [] }],
  funds: [
    {
      name: 'WithdrawalQueueERC721 (stETH)',
      balances: { totalUsdValue: 81_747_527.2 },
      positions: { totalUsdValue: 33_671_872.6 },
    },
    {
      name: 'Lido stETH Token (ETH Buffer)',
      balances: { totalUsdValue: 121_922.66 },
      tokenInfo: { symbol: 'stETH', tokenValue: 26_662_225_806.76 },
    },
    { name: 'Nothing held', balances: null },
  ],
  audits: [
    {
      author: 'Sigma Prime',
      date: '2020-12',
      scope: 'Initial security assessment',
      url: 'https://github.com/lidofinance/audits/blob/main/sigma.pdf',
    },
    { author: 'Quantstamp', date: '2020-12', scope: 'Protocol audit' },
  ],
  governance: {
    framework: 'Aragon',
    voteExecution: 'onchain',
    votingUnit: 'LDO',
    proposalRequirements: 'LDO holders',
    votingProcess: '5d vote, then a 3d timelock.',
    proposalPeriod: { kind: 'fieldRef', resolved: true, seconds: 432_000 },
    executionDelay: { kind: 'fixed', value: '~3 days' },
  },
}

describe('findingsOf', () => {
  it('derives the key findings the way DeFiScan’s page does, in its words', () => {
    const findings = findingsOf(sample)
    expect(findings.map((finding) => [finding.severity, finding.title])).toEqual([
      ['warning', '1 multisig with permissioned access'],
      ['info', '$26.78B TVS'],
      ['warning', '1 external vendor'],
      ['info', '2 out of 3 functions with potential impact on funds have mitigations'],
    ])
    expect(findings[0]?.description).toBe(
      'Multisig wallets provide distributed control but still require trust in a known group of signers. Emergency Execution 5/7 Multisig.',
    )
    expect(findings[1]?.description).toBe(
      'Total Value Secured by the protocol: $115.5M in TVL (funds locked in protocol contracts) and $26.66B in protocol token market cap.',
    )
    expect(findings[2]?.description).toMatch(
      /^The protocol depends on 1 external contract from 1 vendor,/,
    )
    // Only functions that can reach funds count; the delays are listed in DeFiScan's units.
    expect(findings[3]?.description).toBe(
      'Taking into account only functions which can impact funds. Mitigations include time delays (1 day, 3 days) and additional safeguards.',
    )
  })

  it('flags keys that can reach funds, and an immutable protocol with no admin at all', () => {
    const keyed = findingsOf({
      admins: [{ name: 'Deployer', adminType: 'EOA', totalReachableCapital: 723_638 }],
      dependencies: [{ entity: null }, { entity: null }],
    })
    expect(keyed.map((finding) => finding.title)).toEqual([
      '1 EOA with permissioned access',
      '2 external dependencies',
    ])
    expect(keyed[0]).toMatchObject({
      severity: 'critical',
      description:
        'Externally owned account can execute critical functions affecting up to $724K in TVL.',
    })

    const immutable = findingsOf({
      admins: [{ name: 'Factory', adminType: 'Immutable' }],
      contracts: [{ isExternal: false, proxyType: 'immutable' }],
      dependencies: [],
    })
    expect(immutable.map((finding) => [finding.severity, finding.title])).toEqual([
      ['positive', 'Fully immutable protocol'],
      ['positive', 'Fully autonomous protocol'],
    ])
  })

  it('yields nothing from a review without the fields the rules read', () => {
    expect(findingsOf({ project: 'empty' })).toEqual([])
  })
})

describe('headlineOf', () => {
  it('names the flagged findings, else the positive ones, else the published counts', () => {
    const findings = findingsOf(sample)
    expect(headlineOf(findings, sample.totals)).toBe(
      '1 multisig with permissioned access · 1 external vendor',
    )
    const calm = findings.filter((finding) => finding.severity === 'info')
    expect(headlineOf(calm, sample.totals)).toBe('20 admins · $115.5M capital at risk')
    expect(
      headlineOf(
        [
          ...calm,
          {
            title: 'Fully autonomous protocol',
            severity: 'positive',
            category: null,
            description: null,
          },
        ],
        sample.totals,
      ),
    ).toBe('Fully autonomous protocol')
  })
})

describe('countsOf', () => {
  it('uses admin count and capital at risk, not a Stage', () => {
    expect(countsOf(sample.totals)).toBe('20 admins · $115.5M capital at risk')
  })

  it('falls back to contracts when capital at risk is zero', () => {
    expect(countsOf({ adminCount: 0, totalCapitalAtRisk: 0, contractCount: 18 })).toBe(
      '0 admins · 18 contracts',
    )
  })
})

describe('assessReview', () => {
  it('quotes DeFiScan totals, description and top admins beside the findings', () => {
    const assessed = assessReview('lido', sample)
    expect(assessed).toMatchObject({
      slug: 'lido',
      headline: '1 multisig with permissioned access · 1 external vendor',
      summary: 'Lido is a liquid-staking protocol. More detail follows.',
      updatedAt: '2025-06-19',
      compiledAt: '2026-09-30',
      chain: 'Ethereum',
      url: 'https://www.defiscan.info/protocol/lido',
    })
    expect(assessed?.details.slice(0, 3)).toEqual([
      { name: 'Admins', value: '20' },
      { name: 'Contracts', value: '256' },
      { name: 'Permissioned functions', value: '498' },
    ])
    // Admins moved to their own table; the breakdown keeps the totals only.
    expect(assessed?.details.some((detail) => detail.name === 'Lido DAO Agent')).toBe(false)
    expect(assessed?.findings).toHaveLength(4)
  })

  it('draws what DeFiScan lists as blocks, in page order', () => {
    const blocks = assessReview('lido', sample)?.blocks ?? []
    expect(blocks.map((block) => [block.type, 'title' in block ? block.title : undefined])).toEqual(
      [
        ['findings', undefined],
        ['facts', 'Governance'],
        ['text', 'Voting process'],
        ['bars', 'Funds held by contracts'],
        ['bars', 'Token supply value'],
        ['table', 'Admins'],
        ['table', 'Audits'],
      ],
    )
  })

  it('states governance fields as published, reading a contract field as its period', () => {
    const governance = assessReview('lido', sample)?.blocks.find((block) => block.type === 'facts')
    expect(governance).toMatchObject({
      items: [
        { name: 'Framework', value: 'Aragon' },
        { name: 'Vote execution', value: 'onchain' },
        { name: 'Voting unit', value: 'LDO' },
        { name: 'Proposal requirements', value: 'LDO holders' },
        { name: 'Proposal period', value: '5 days' },
        { name: 'Execution delay', value: '~3 days' },
      ],
    })
    const voting = assessReview('lido', sample)?.blocks.find((block) => block.type === 'text')
    expect(voting).toMatchObject({
      title: 'Voting process',
      paragraphs: ['5d vote, then a 3d timelock.'],
    })
  })

  it('keeps contract holdings apart from the token’s market value, largest bar first', () => {
    const bars = assessReview('lido', sample)?.blocks.filter((block) => block.type === 'bars')
    expect(bars?.[0]).toMatchObject({
      scale: 'USD held by each contract in DeFiScan’s funds list',
      items: [
        { label: 'WithdrawalQueueERC721 (stETH)', value: 81_747_527.2 },
        { label: 'WithdrawalQueueERC721 (stETH) · positions', value: 33_671_872.6 },
        { label: 'Lido stETH Token (ETH Buffer)', value: 121_922.66 },
      ],
    })
    expect(bars?.[1]).toMatchObject({
      items: [{ label: 'Lido stETH Token (ETH Buffer)', value: 26_662_225_806.76 }],
    })
  })

  it('lists every admin in DeFiScan’s order and each audit with its report link', () => {
    const tables = assessReview('lido', sample)?.blocks.filter((block) => block.type === 'table')
    const admins = tables?.[0]
    expect(admins?.type === 'table' && admins.rows.map((row) => row.name)).toEqual([
      'Deposit Guardian EOA',
      'Lido DAO Agent',
      'Emergency Execution 5/7 Multisig',
    ])
    expect(admins?.type === 'table' && admins.rows[1]).toMatchObject({
      type: 'Contract',
      governance: 'Yes',
      capital: 115_541_322.47,
      tokens: null,
    })
    const audits = tables?.[1]
    expect(audits?.type === 'table' && audits.rows).toEqual([
      {
        author: 'Sigma Prime',
        url: 'https://github.com/lidofinance/audits/blob/main/sigma.pdf',
        date: '2020-12',
        scope: 'Initial security assessment',
      },
      { author: 'Quantstamp', url: null, date: '2020-12', scope: 'Protocol audit' },
    ])
  })

  it('says so when a list is cut to the block limit', () => {
    const audits = Array.from({ length: 120 }, (_, index) => ({ author: `Auditor ${index}` }))
    const table = assessReview('big', { ...sample, audits })?.blocks.find(
      (block) => block.type === 'table' && block.title === 'Audits',
    )
    expect(table?.type === 'table' && table.rows).toHaveLength(100)
    expect(table).toMatchObject({ note: 'First 100 of 120 audits.' })
  })

  it('omits a block DeFiScan gives nothing for', () => {
    const { project, totals, admins } = sample
    const types = assessReview('bare', { project, totals, admins })?.blocks.map(
      (block) => block.type,
    )
    expect(types).toEqual(['findings', 'table'])
  })

  it('produces cells the schema accepts', () => {
    const result = assess([assessReview('lido', sample)!])
    expect(validateFeedData({ ...result, status: 'ok', since: '2026-11-29' })).toBeNull()
  })

  it('returns null when the review has no usable totals', () => {
    expect(assessReview('empty', { project: 'empty' })).toBeNull()
  })
})

describe('assess', () => {
  it('keeps the review date distinct from the compile date in the note, and carries the findings', () => {
    const assessed = assessReview('lido', sample)
    expect(assessed).not.toBeNull()
    const result = assess([assessed!])
    expect(result.value).toBe('1 multisig with permissioned access · 1 external vendor')
    expect(result.updatedAt).toBe('2025-06-19')
    expect(result.note).toContain('Review covers Ethereum.')
    expect(result.note).toContain('derives from this review, under its rules and in its words')
    expect(result.note).toContain('compiled JSON was rebuilt on 2026-09-30')
    expect(result.blocks?.find((block) => block.type === 'findings')).toMatchObject({
      items: expect.arrayContaining([expect.objectContaining({ title: '$26.78B TVS' })]),
    })
    expect(
      result.blocks?.some(
        (block) => block.type === 'text' && block.title === 'Reviews read for this protocol',
      ),
    ).toBe(false)
    expect(result.extra).toBeUndefined()
  })
})

const DATA = 'https://www.defiscan.info/data'
const lido = { id: 'lido', name: 'Lido', category: 'liquid-staking' }

describe('collect', () => {
  it('reads every slug a row maps to and names them all in the note', async () => {
    const ctx = fakeContext(
      {
        [`${DATA}/lido/compiled-review.json`]: sample,
        [`${DATA}/lido-csm/compiled-review.json`]: {
          project: 'lido-csm',
          publishedAt: '2025-08-01T00:00:00.000Z',
          totals: { adminCount: 3, contractCount: 18 },
        },
        [`${DATA}/lido-v3/compiled-review.json`]: null,
      },
      { mapping: { lido: ['lido', 'lido-csm', 'lido-v3'] } },
    )
    const result = await adapter.collect({ protocol: lido, ctx, prepared: undefined })
    expect(result).toMatchObject({
      // A review without the fields the findings read keeps the published counts.
      value: '1 multisig with permissioned access · 1 external vendor · 3 admins · 18 contracts',
      updatedAt: '2025-08-01',
      url: 'https://www.defiscan.info/protocol/lido',
    })
    expect(result?.note).toContain('2 reviews: lido, lido-csm')
    const reviews = result?.blocks?.find(
      (block) => block.type === 'text' && block.title === 'Reviews read for this protocol',
    )
    expect(reviews).toMatchObject({ title: 'Reviews read for this protocol' })
    expect(reviews?.type === 'text' && reviews.paragraphs).toHaveLength(2)
    expect(ctx.requests).toHaveLength(3)
  })

  it('answers null for a protocol the mapping leaves out', async () => {
    const ctx = fakeContext({}, { mapping: { lido: ['lido'] } })
    await expect(
      adapter.collect({
        protocol: { id: 'curve', name: 'Curve', category: 'dex' },
        ctx,
        prepared: undefined,
      }),
    ).resolves.toBeNull()
    expect(ctx.requests).toEqual([])
  })
})
