import { describe, expect, it } from 'vitest'
import { validateFeedData, validateMetricData } from './validate.ts'

const since = '2026-10-01T00:00:00.000Z'

describe('validateFeedData', () => {
  it('accepts a cell with data, one without, and an error', () => {
    expect(
      validateFeedData({
        status: 'ok',
        value: 'Stage 1',
        details: [{ name: 'Chain', value: 'L' }],
        url: 'https://example.com/p',
        blocks: [
          { type: 'facts', items: [{ name: 'Listed', value: '3' }] },
          { type: 'text', paragraphs: ['A note.'] },
        ],
        since,
      }),
    ).toBeNull()
    expect(validateFeedData({ status: 'none', note: 'Nothing mapped.', since })).toBeNull()
    expect(validateFeedData({ status: 'error', note: 'HTTP 503', since })).toBeNull()
  })

  it('names what is wrong', () => {
    expect(validateFeedData({ status: 'ok', value: 'Stage 1', since })).toContain('url')
    expect(validateFeedData({ status: 'ok', value: 42, url: 'https://x', since })).toContain(
      'string',
    )
    // `extra` was retired with the blocks: a cell that still carries it is not a cell.
    expect(
      validateFeedData({ status: 'ok', value: 'x', url: 'https://x', since, extra: { facts: [] } }),
    ).toContain('additional properties')
    expect(validateFeedData({ status: 'ok', value: 'x', url: 'https://x' })).toContain('since')
  })
})

describe('validateFeedData blocks', () => {
  const cell = (blocks: unknown) => ({
    status: 'ok',
    value: 'x',
    url: 'https://example.com/p',
    blocks,
    since,
  })
  const table = {
    type: 'table',
    title: 'Audits',
    columns: [
      { key: 'author', label: 'Auditor', href: 'url' },
      { key: 'date', label: 'Date' },
      { key: 'tvl', label: 'TVL', format: 'usd' },
    ],
    rows: [
      { author: 'OpenZeppelin', url: 'https://example.com/a.pdf', date: '2021-11', tvl: null },
    ],
  }
  const bars = {
    type: 'bars',
    title: 'TVS distribution',
    scale: 'Share of the value secured, as the feed lists it',
    items: [{ label: 'aEthWETH', value: 3.79e9, display: '$3.79B' }],
  }

  it('accepts every block type, in the order given', () => {
    const blocks = [
      { type: 'facts', items: [{ name: 'Listed', value: '3' }] },
      { type: 'text', paragraphs: ['A note.'] },
      {
        type: 'findings',
        items: [{ title: 'T', severity: null, category: null, description: null }],
      },
      table,
      bars,
    ]
    expect(validateFeedData(cell(blocks))).toBeNull()
  })

  it('rejects an unknown type and fields a block does not define', () => {
    expect(validateFeedData(cell([{ type: 'radar', items: [] }]))).toContain('oneOf')
    expect(validateFeedData(cell([{ ...bars, color: 'red' }]))).toContain('additional properties')
  })

  it('wants the feed to say what the bars measure, and no negative bar', () => {
    const unscaled = { type: bars.type, items: bars.items }
    expect(validateFeedData(cell([unscaled]))).toContain('oneOf')
    expect(
      validateFeedData(cell([{ ...bars, items: [{ label: 'a', value: -1, display: '-1' }] }])),
    ).toContain('oneOf')
  })

  it('takes a fixed scale for the bars, and no bar longer than it', () => {
    const score = { ...bars, max: 100, items: [{ label: 'Trust', value: 50, display: '50' }] }
    expect(validateFeedData(cell([score]))).toBeNull()
    expect(validateFeedData(cell([{ ...score, max: 0 }]))).toContain('oneOf')
    const over = { ...score, items: [{ label: 'Trust', value: 101, display: '101' }] }
    expect(validateFeedData(cell([over]))).toContain('above the block')
  })

  it('keeps a table’s rows to the fields its columns name', () => {
    const typo = { ...table, rows: [{ author: 'OpenZeppelin', dat: '2021-11' }] }
    expect(validateFeedData(cell([typo]))).toContain('"dat" is not a column')
    const twice = { ...table, columns: [table.columns[0], table.columns[0]] }
    expect(validateFeedData(cell([twice]))).toContain('unique')
  })

  it('takes a bar column with the scale of the feed, and no value above it', () => {
    const scored = (max: number | undefined, score: number, format: 'bar' | 'usd' = 'bar') => ({
      type: 'table',
      columns: [{ key: 'score', label: 'Score', format, ...(max ? { max } : {}) }],
      rows: [{ score }],
    })
    expect(validateFeedData(cell([scored(10, 9)]))).toBeNull()
    expect(validateFeedData(cell([scored(undefined, 9)]))).toBeNull()
    expect(validateFeedData(cell([scored(10, 11)]))).toContain('above the column')
    expect(validateFeedData(cell([scored(10, 1, 'usd')]))).toContain('not a bar')
  })

  it('caps a block at 100 rows', () => {
    const rows = Array.from({ length: 101 }, (_, index) => ({ author: `A${index}` }))
    expect(validateFeedData(cell([{ ...table, rows }]))).toContain('oneOf')
  })
})

describe('validateMetricData', () => {
  it('wants a number or null, never a string', () => {
    expect(validateMetricData({ value: 12.5, fetchedAt: since })).toBeNull()
    expect(validateMetricData({ value: null, note: 'none', fetchedAt: since })).toBeNull()
    expect(validateMetricData({ value: '12.5', fetchedAt: since })).toContain('number')
  })

  it('takes incidents with or without a technique, an id and the loss as written', () => {
    const base = {
      date: '2025-03-11',
      name: 'ZeroExSettler',
      amountUsd: null,
      classification: 'Arbitrary External Call',
      returnedFunds: null,
      source: 'https://example.com/report',
    }
    const stored = (incident: object) =>
      validateMetricData({ value: 1, fetchedAt: since, extra: { incidents: [incident] } })

    expect(stored({ ...base, technique: 'Flashloan' })).toBeNull()
    expect(
      stored({ ...base, id: 'defihacklabs:20250311:ZeroExSettler', lossText: '3,008 USDT' }),
    ).toBeNull()
    expect(stored({ ...base, lossText: 'x'.repeat(81) })).toContain('80')
    expect(stored({ ...base, id: '' })).toContain('fewer than 1')
    expect(stored({ ...base, poc: 'src/test/x.sol' })).toContain('additional properties')
    const details = [{ name: 'Verification', value: 'confirmed' }]
    expect(stored({ ...base, id: 'H027', details })).toBeNull()
    expect(stored({ ...base, details: [{ name: 'Verification', value: '' }] })).toContain(
      'fewer than 1',
    )
    expect(stored({ ...base, details: [{ name: 'Audit', value: 'x'.repeat(121) }] })).toContain(
      '120',
    )
    const withoutClassification: Partial<typeof base> = { ...base }
    delete withoutClassification.classification
    expect(stored(withoutClassification)).toContain('classification')
  })

  it('knows the governance bodies the governance metric stores', () => {
    const bodies = [
      { name: 'Governor', address: '0x309a', kind: 'token-vote', token: 'COMP' },
      { name: 'Risk Council', address: '0x47c7', kind: 'multisig', threshold: 2, signers: 2 },
    ]
    expect(validateMetricData({ value: 86400, fetchedAt: since, extra: { bodies } })).toBeNull()
    expect(
      validateMetricData({
        value: 86400,
        fetchedAt: since,
        extra: {
          bodies: [{ name: 'Risk Council', address: '0x47c7', kind: 'multisig', threshold: 2 }],
        },
      }),
    ).toContain('signers')
  })
})
