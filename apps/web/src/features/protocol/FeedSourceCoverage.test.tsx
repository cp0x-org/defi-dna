import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { Feed, FeedData, Protocol } from '@defi-dna/data'
import { FeedSource } from './RiskIntelligence.tsx'

const make = (assesses: Feed['assesses']): Feed => ({
  id: 'example',
  name: 'Example Feed',
  topic: 'Risk',
  focus: 'Rates things.',
  assesses,
  homepage: 'https://example.com',
  enabled: true,
})
const protocol: Protocol = { id: 'example-v1', name: 'Example v1', category: 'lending' }
const ok: FeedData = { status: 'ok', value: '24 vaults rated', since: '2026-11-30T00:00:00.000Z' }
const render = (feed: Feed, data?: FeedData) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <FeedSource feed={feed} data={data} protocol={protocol} />
    </MemoryRouter>,
  )

describe('FeedSource coverage', () => {
  it('labels a vault-level reading as partial and says why', () => {
    const html = render(make('vault'), ok)
    expect(html).toContain('>Partial<')
    expect(html).toContain('title="Rates individual vaults of Example v1, not the protocol."')
  })

  it('does not label a protocol-level reading', () => {
    expect(render(make('protocol'), ok)).not.toContain('>Partial<')
    expect(render(make('deployment'), ok)).not.toContain('>Partial<')
  })

  it('does not call a gap partial', () => {
    const html = render(make('vault'), { status: 'none', since: ok.since })
    expect(html).not.toContain('>Partial<')
    expect(html).toContain('No current Example Feed data for Example v1.')
  })
})
