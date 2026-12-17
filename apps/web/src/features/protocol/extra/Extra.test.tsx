import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { GovernanceExtra, IncidentsExtra, TvlComponentsExtra } from './MetricExtras.tsx'
import { TextExtra } from './TextExtra.tsx'

describe('metric extra views', () => {
  it('renders each metric extra only when its JSON field exists', () => {
    const tvl = renderToStaticMarkup(
      <TvlComponentsExtra components={[{ id: '42', name: 'Example', tvl: 1200 }]} />,
    )
    expect(tvl).toContain('DefiLlama TVL components')
    expect(tvl).toContain('Example')
    expect(renderToStaticMarkup(<TvlComponentsExtra />)).toBe('')

    const incidents = renderToStaticMarkup(
      <IncidentsExtra
        incidents={[
          {
            date: '2026-01-01',
            name: 'Incident',
            amountUsd: 100,
            classification: 'Exploit',
            technique: 'Oracle',
            returnedFunds: 50,
            source: 'https://example.com/report',
          },
          {
            id: 'defihacklabs:20250311:ZeroExSettler',
            date: '2025-03-11',
            name: 'ZeroExSettler',
            amountUsd: null,
            lossText: '3,008 USDT',
            classification: 'Arbitrary External Call',
            returnedFunds: null,
            source: null,
          },
        ]}
        sourceName="DefiLlama"
      />,
    )
    expect(incidents).toContain('Incident')
    expect(incidents).toContain('Report')
    expect(incidents).toContain('Incident history recorded by DefiLlama')
    // No technique and no USD figure: dashes, and the loss as the source wrote it.
    expect(incidents).toContain('3,008 USDT')
    expect(incidents).toContain('<td class="muted">—</td>')
    expect(renderToStaticMarkup(<IncidentsExtra sourceName="DefiLlama" />)).toBe('')
    expect(
      renderToStaticMarkup(<IncidentsExtra incidents={[]} sourceName="DeFiHackLabs" />),
    ).toContain('DeFiHackLabs lists no incident against this protocol version.')
    expect(renderToStaticMarkup(<TextExtra />)).toBe('')
  })
})

describe('the governance metric view', () => {
  it('shows the timelock delay in readable units with the facts as read', () => {
    const html = renderToStaticMarkup(
      <GovernanceExtra
        value={172800}
        facts={[
          {
            name: 'Timelock delay',
            value: '172800 s (2 days)',
            description: 'delay() on Timelock 0x6d903f6003cca6255D85CcA4D3B5E5146dC33925',
          },
          { name: 'Community multisig', value: '5 of 9 signers' },
        ]}
      />,
    )
    expect(html).toMatch(/>Timelock<\/div><div[^>]*>2 days<\/div>/)
    expect(html).toContain('172,800 seconds')
    expect(html).toContain('Community multisig')
    expect(html).toContain('5 of 9 signers')
    // The read behind a fact is shown, with the contract linked to Etherscan's read tab.
    expect(html).toContain('delay() on Timelock ')
    expect(html).toContain(
      'href="https://etherscan.io/address/0x6d903f6003cca6255D85CcA4D3B5E5146dC33925#readContract"',
    )
  })

  it('says when no contract read is a timelock, without judging it', () => {
    const html = renderToStaticMarkup(
      <GovernanceExtra
        value={null}
        facts={[{ name: 'Morpho Blue owner', value: '0xcba2 (Safe)' }]}
      />,
    )
    expect(html).toContain('No timelock found in the contracts checked.')
    expect(html).not.toContain('>Timelock<')
    expect(html).toContain('Morpho Blue owner')
  })
})
