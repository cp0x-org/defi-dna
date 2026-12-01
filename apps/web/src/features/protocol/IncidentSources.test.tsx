import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type {
  ExtraIncident,
  Metric,
  MetricData,
  ProtocolDetail,
  SourceStatus,
} from '@defi-dna/data'
import { incidentSources } from '../../shared/lib/registry.ts'
import { IncidentSources } from './IncidentSources.tsx'

const llama: Metric = {
  id: 'incidents',
  name: 'DefiLlama · Incident history',
  homepage: 'https://defillama.com/hacks',
  kind: 'incidents',
}
const dhl: Metric = {
  id: 'defihacklabs',
  name: 'DeFiHackLabs · Incident history',
  homepage: 'https://github.com/SunWeb3Sec/DeFiHackLabs',
  kind: 'incidents',
  attribution: 'Incident list from DeFiHackLabs by SunWeb3Sec, licensed under Apache-2.0.',
  licenseUrl: 'https://github.com/SunWeb3Sec/DeFiHackLabs/blob/main/LICENSE',
}

const fetchedAt = '2026-11-28T22:27:10.750Z'
const incident = (fields: Partial<ExtraIncident>): ExtraIncident => ({
  date: '2023-07-30',
  name: 'Curve',
  amountUsd: null,
  classification: 'Reentrancy',
  returnedFunds: null,
  source: 'https://example.com/report',
  ...fields,
})
const listed = (incidents: ExtraIncident[], note?: string): MetricData => ({
  value: incidents.length,
  fetchedAt,
  url: 'https://example.com/source',
  ...(note ? { note } : {}),
  extra: { incidents },
})

// The same event in both sources, with the figures each one published.
const curveLlama = incident({
  name: 'Curve DEX',
  amountUsd: 61_700_000,
  classification: 'Reentrancy',
  technique: 'Vyper Compiler Bug',
})
const curveDhl = incident({
  id: 'defihacklabs:20230730:Curve',
  amountUsd: 41_000_000,
  lossText: '~ $41M',
  classification: 'Vyper Compiler Bug && Reentrancy',
})

const record = (metrics: Record<string, MetricData> | null): ProtocolDetail => ({
  protocolId: 'curve',
  feeds: {},
  metrics,
})
const render = (
  metrics: Record<string, MetricData> | null,
  sources?: Record<string, SourceStatus>,
  list: Metric[] = [llama, dhl],
) =>
  renderToStaticMarkup(
    <IncidentSources record={record(metrics)} sources={sources} metrics={list} />,
  )

describe('IncidentSources', () => {
  it('reads every metric of kind "incidents", the dashboard source first', () => {
    expect(incidentSources.map((metric) => metric.id)).toEqual([
      'incidents',
      'ack3',
      'defi-crime-landscape',
      'defihacklabs',
    ])
  })

  it('names the static 2013–2022 dataset as such, with its own licence', () => {
    const crime = incidentSources.find((metric) => metric.id === 'defi-crime-landscape')!
    const html = render(
      {
        'defi-crime-landscape': {
          ...listed(
            [
              incident({
                id: '398',
                date: '2021-09-29',
                name: 'Compound Finance',
                amountUsd: 80_000_000,
                classification: 'Contract vulnerability · Logical bug/custom flaw',
                technique: 'Technical vulnerability',
                details: [
                  { name: 'Record key', value: '398' },
                  { name: 'Implication of actor', value: 'Target' },
                ],
              }),
            ],
            'A static historical dataset, not a live feed: version 2 of “Mapping the DeFi Crime Landscape”, published 2025-01-20, lists events dated 2013-10-23 to 2022-12-31 and nothing later.',
          ),
          updatedAt: '2025-01-20',
        },
      },
      undefined,
      [crime],
    )
    expect(html).toContain('DeFi Crime Landscape <em>1</em>')
    expect(html).toContain('Published by DeFi Crime Landscape</dt><dd>2025-01-20')
    expect(html).toContain('2013-10-23 to 2022-12-31 and nothing later')
    expect(html).toContain('Implication of actor: Target')
    expect(html).toContain('DeFi Crime Landscape · 2013–2022 dataset, version 2')
    expect(html).toContain('never the aggregators')
    expect(html).toContain('https://creativecommons.org/licenses/by/4.0/')
  })

  it('gives each source its own tab and count, and shows one source at a time', () => {
    const html = render({
      incidents: listed([curveLlama, incident({ date: '2022-08-09', name: 'Curve DEX' })]),
      defihacklabs: listed([curveDhl]),
    })
    expect(html).toContain('role="tablist"')
    expect(html).toMatch(/aria-selected="true"[^>]*>DefiLlama <em>2<\/em>/)
    expect(html).toMatch(/aria-selected="false"[^>]*>DeFiHackLabs <em>1<\/em>/)
    // One tab in the Tab order (the selected one); the arrows reach the others.
    expect(html).toMatch(/id="incidents-tab-incidents" aria-selected="true"[^>]*tabindex="0"/)
    expect(html).toMatch(/id="incidents-tab-defihacklabs" aria-selected="false"[^>]*tabindex="-1"/)
    expect(html).toContain('role="tabpanel" id="incidents-incidents"')
    // Two lists are never added together.
    expect(html).not.toContain('<em>3</em>')
    // The panel holds DefiLlama's rows and figure only.
    expect(html).toContain('$61.7M')
    expect(html).not.toContain('$41.0M')
    expect(html).toContain('Incidents DefiLlama lists')
    expect(html).toContain('28 Nov 2026')
  })

  it('keeps conflicting losses apart, each in its own source', () => {
    const metrics = { incidents: listed([curveLlama]), defihacklabs: listed([curveDhl]) }
    const dhlFirst = render(metrics, undefined, [dhl, llama])
    expect(dhlFirst).toContain('$41.0M')
    expect(dhlFirst).toContain('~ $41M')
    expect(dhlFirst).not.toContain('$61.7M')
    expect(dhlFirst).toContain('Apache-2.0')
    expect(dhlFirst).toContain('https://github.com/SunWeb3Sec/DeFiHackLabs/blob/main/LICENSE')
  })

  it('works with a single source', () => {
    const html = render({ defihacklabs: listed([curveDhl]) }, undefined, [dhl])
    expect(html.match(/role="tab"/g)).toHaveLength(1)
    expect(html).toContain('DeFiHackLabs <em>1</em>')
  })

  it('shows a missing loss as a dash, with the words the source used', () => {
    const html = render(
      {
        defihacklabs: listed([
          incident({ id: 'a', name: 'ZeroExSettler', lossText: '3,008 USDT' }),
          incident({ id: 'b', name: 'NoLoss', classification: '' }),
        ]),
      },
      undefined,
      [dhl],
    )
    expect(html).toContain('3,008 USDT')
    expect(html).not.toContain('$3')
    expect(html.match(/<td class="num mono">—/g)?.length).toBeGreaterThanOrEqual(2)
  })

  it('tells an empty list, an unmapped version, a missing list and a load failure apart', () => {
    expect(render({ incidents: listed([]) })).toContain(
      'DefiLlama lists no incident against this protocol version.',
    )
    expect(render({ incidents: { value: null, fetchedAt } })).toContain(
      'No DefiLlama entry is mapped to this version',
    )
    // An unmapped version claims nothing about who attributes incidents.
    expect(render({ incidents: { value: null, fetchedAt } })).not.toContain('call')
    expect(render({})).toContain('DefiLlama’s incident list was not collected for this version.')
    const failed = render(null)
    expect(failed).toContain('could not be loaded. This is our failure, not an empty list.')
    expect(failed).toContain('DefiLlama <em>—</em>')
  })

  it('says when the shown copy is older than the latest refresh', () => {
    const stale = render(
      { incidents: listed([curveLlama]) },
      {
        incidents: {
          lastRunAt: '2026-11-28T17:17:00.000Z',
          lastOkAt: '2026-11-27T05:17:00.000Z',
          note: 'HTTP 503 for GET https://api.llama.fi/hacks',
        },
      },
    )
    expect(stale).toContain('The latest refresh could not read DefiLlama (HTTP 503')
    expect(stale).toContain('$61.7M')
    expect(stale).toContain('27 Nov 2026')

    const fresh = render(
      { incidents: listed([curveLlama]) },
      {
        incidents: {
          lastRunAt: '2026-11-28T17:17:00.000Z',
          lastOkAt: '2026-11-28T17:17:00.000Z',
        },
      },
    )
    expect(fresh).not.toContain('latest refresh could not read')

    // Never read at all: the failure is the note, and nothing else is shown.
    const unread = render({ incidents: { value: null, fetchedAt, note: 'HTTP 503' } })
    expect(unread).toContain('could not be read for this version: HTTP 503')
  })

  it('shows a dated release with its own publication date, id, chains and evidence grade', () => {
    const ack3 = incidentSources.find((metric) => metric.id === 'ack3')!
    const html = render(
      {
        ack3: {
          ...listed(
            [
              incident({
                id: 'H027',
                date: '2026-03-10',
                name: 'Aave V3',
                amountUsd: 862_000,
                classification: 'CAPO Oracle Misconfiguration',
                details: [
                  { name: 'ack3 id', value: 'H027' },
                  { name: 'Chains', value: 'Ethereum' },
                  { name: 'Verification', value: 'confirmed' },
                  { name: 'Independent sources', value: '4' },
                ],
              }),
            ],
            'A versioned historical dataset, not a live feed: ack3 version 1.0, published 2026-07-24, lists incidents dated 2026-01-01 to 2026-06-29.',
          ),
          updatedAt: '2026-07-24',
        },
      },
      undefined,
      [ack3, llama],
    )
    expect(html).toContain('ack3 <em>1</em>')
    // The source's date and ours are two facts, never one.
    expect(html).toContain('Published by ack3</dt><dd>2026-07-24')
    expect(html).toContain('Collected by defidna</dt><dd>28 Nov 2026')
    expect(html).toContain(
      'ack3 id: H027 · Chains: Ethereum · Verification: confirmed · Independent sources: 4',
    )
    expect(html).toContain('$862K')
    expect(html).toContain('not a live feed')
    expect(html).toContain('Version 1.0')
    expect(html).toContain('https://creativecommons.org/licenses/by/4.0/')
    expect(html).toContain('ack3 · H1 2026 incident dataset, version 1.0')
    // No audit history is shown: the dataset's audit labels are not stored.
    expect(html).not.toMatch(/audited|auditors|in scope/i)
    // A source without a publication date keeps the three facts.
    expect(render({ incidents: listed([curveLlama]) })).toContain('facts three inc-facts')
  })

  it('prints no stored JSON and needs at least one source', () => {
    const html = render({ incidents: listed([curveLlama]) })
    expect(html).not.toContain('{&quot;')
    expect(html).not.toContain('<pre')
    expect(render({}, undefined, [])).toContain('No incident source is connected.')
  })
})
