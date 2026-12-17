import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { Change, MetricData, Protocol, ProtocolDetail } from '@defi-dna/data'
import { formatUsd } from '../../shared/lib/view.ts'
import { OverviewTab } from './OverviewTab.tsx'
import { summarizeRecord } from './record.ts'

const protocol: Protocol = { id: 'example-dex', name: 'Example DEX', category: 'dex' }
const fetchedAt = '2026-12-02T05:00:00.000Z'
const record = (metrics: Record<string, MetricData>): ProtocolDetail => ({
  protocolId: protocol.id,
  feeds: {},
  metrics,
})
const render = (detail: ProtocolDetail, changes: Change[] = []) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <OverviewTab
        protocol={protocol}
        record={detail}
        versions={[protocol]}
        summary={summarizeRecord(detail)}
        changes={changes}
        changelogError={null}
        changelogLoading={false}
      />
    </MemoryRouter>,
  )

const noTvl: MetricData = {
  value: null,
  note: 'DefiLlama publishes no Ethereum TVL for Example DEX.',
  fetchedAt,
}
const volume: MetricData = {
  value: 1234567890,
  updatedAt: '2026-12-01',
  url: 'https://defillama.com/protocol/example-dex',
  note: 'Ethereum volume as DefiLlama records it, summed over 30 daily figures from 2026-11-02 to 2026-12-01.',
  fetchedAt,
}

describe('Latest changes', () => {
  const change: Change = {
    protocolId: protocol.id,
    protocolName: protocol.name,
    feedId: 'example',
    ts: fetchedAt,
    from: 'C',
    to: 'B',
  }

  it('distinguishes first values, short comparisons and withdrawn values', () => {
    const first = render(record({}), [{ ...change, from: null }])
    expect(first).toContain('published a first value')
    expect(first).not.toContain('<s>')
    expect(render(record({}), [change])).toContain('<s>C</s> → B')
    expect(render(record({}), [{ ...change, to: null }])).toContain('<s>C</s> → No data')
  })

  it('keeps the full previous assessment available in a folded run', () => {
    const from =
      'Control: orange · Ability to exit: red · Autonomy: red · Open Access: orange · Verifiability: green'
    const html = render(record({}), [
      { ...change, to: null },
      { ...change, ts: '2026-12-01T01:00:00Z', from, to: 'C' },
    ])
    expect(html).toContain('Latest: No data')
    expect(html).toContain('Show 2 changes')
    expect(html).toContain(`<summary>Previous value</summary>${from}</details>`)
    expect(html).not.toContain(`<s>${from}</s>`)
  })
})

describe('OverviewTab TVL card', () => {
  it('says why a protocol has no TVL, in the source’s words', () => {
    const html = render(record({ tvl: noTvl }))
    expect(html).toContain('Not available')
    expect(html).toContain('DefiLlama publishes no Ethereum TVL for Example DEX.')
  })

  it('shows the 30-day volume where TVL does not apply, with its days and its source', () => {
    const html = render(record({ tvl: noTvl, volume }))
    expect(html).toContain('30-day volume')
    expect(html).toContain(formatUsd(1234567890) as string)
    expect(html).toContain('summed over 30 daily figures from 2026-11-02 to 2026-12-01')
    expect(html).toContain('href="https://defillama.com/protocol/example-dex"')
  })

  it('keeps the volume section, with its reason, when there is no figure to show', () => {
    const html = render(
      record({
        tvl: noTvl,
        volume: {
          value: null,
          url: 'https://defillama.com/protocol/example-dex',
          note: 'DefiLlama publishes no Ethereum volume for Example DEX.',
          fetchedAt,
        },
      }),
    )
    expect(html).toContain('30-day volume')
    expect(html).toContain('DefiLlama publishes no Ethereum volume for Example DEX.')
  })

  it('dates the volume by its own reading, so a value kept from an earlier run shows its age', () => {
    const html = render(
      record({
        tvl: noTvl,
        volume: {
          value: 1234567890,
          url: 'https://defillama.com/protocol/example-dex',
          note: 'The 30-day Ethereum figure, as DefiLlama publishes it.',
          fetchedAt: '2026-11-20T05:00:00.000Z',
        },
      }),
    )
    expect(html).toContain('via DefiLlama · data cut 2 Dec 2026')
    expect(html).toContain(
      'The 30-day Ethereum figure, as DefiLlama publishes it. Data cut 20 Nov 2026.',
    )
  })

  it('shows no volume section for a protocol the volume metric does not cover', () => {
    const html = render(
      record({ tvl: { value: 987654321, fetchedAt }, volume: { value: null, fetchedAt } }),
    )
    expect(html).not.toContain('30-day volume')
  })

  it('shows no volume section when the source did not answer for the row, only a collection placeholder', () => {
    const placeholder: MetricData = {
      value: null,
      note: 'HTTP 503 for https://api.llama.fi/overview/aggregators',
      fetchedAt,
    }
    for (const tvl of [noTvl, { value: 987654321, fetchedAt }]) {
      const html = render(record({ tvl, volume: placeholder }))
      expect(html).not.toContain('30-day volume')
      expect(html).not.toContain('HTTP 503')
    }
  })

  it('leaves the card of a protocol with TVL as it was', () => {
    const html = render(record({ tvl: { value: 987654321, fetchedAt } }))
    expect(html).toContain(formatUsd(987654321) as string)
    expect(html).not.toContain('30-day volume')
    expect(html).not.toContain('Not available')
  })
})
