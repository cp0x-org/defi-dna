import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { Feed } from '@defi-dna/data'
import type { Tone } from '../../shared/lib/status.ts'
import { FeedReadingCell } from './FeedReadingCell.tsx'

const make = (name: string, assesses: Feed['assesses']): Feed => ({
  id: name.toLowerCase().replace(/\s+/g, '-'),
  name,
  topic: 'Risk',
  focus: 'Rates things.',
  assesses,
  homepage: 'https://example.com',
  enabled: true,
})
const vaults = make('Vault Feed', 'vault')
const protocol = make('Protocol Feed', 'protocol')
const render = (feed: Feed, tone: Tone) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <FeedReadingCell protocolId="example-v1" feed={feed} tone={tone} />
    </MemoryRouter>,
  )

describe('FeedReadingCell coverage', () => {
  it('marks a vault-level reading as partial, on the dot and in its label', () => {
    const html = render(vaults, 'inf')
    expect(html).toContain('aria-label="Vault Feed: Partial · Data available"')
    expect(html).toContain('class="dot st-inf partial"')
  })

  it('keeps the feed’s own colour on a partial dot', () => {
    expect(render(vaults, 'neg')).toContain('class="dot st-neg partial"')
  })

  it('does not mark a protocol-level reading', () => {
    const html = render(protocol, 'pos')
    expect(html).toContain('aria-label="Protocol Feed: Positive"')
    expect(html).toContain('class="dot st-pos"')
    expect(html).not.toContain('Partial')
  })

  it('says not yet covered where the feed has nothing, whatever it assesses', () => {
    for (const feed of [vaults, protocol]) {
      const html = render(feed, 'none')
      expect(html).toContain(`aria-label="${feed.name}: Not yet covered"`)
      expect(html).not.toContain('partial')
    }
  })
})
