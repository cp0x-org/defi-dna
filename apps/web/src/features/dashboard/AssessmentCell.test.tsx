import type { FeedBrief } from '@defi-dna/data'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { feeds } from '../../shared/lib/registry.ts'
import type { Tone } from '../../shared/lib/status.ts'
import { AssessmentCell } from './AssessmentCell.tsx'
import { RiskFeedList } from './MatrixHead.tsx'

const protocol = feeds.find((feed) => feed.assesses === 'protocol')
const vault = feeds.find((feed) => feed.assesses === 'vault')
const brief: FeedBrief = { value: 'Grade A' }

const render = (view: 'bars' | 'ring', tones: Record<string, Tone>) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <AssessmentCell
        protocolId="curve"
        view={view}
        tones={tones}
        briefs={protocol ? { [protocol.id]: brief } : {}}
      />
    </MemoryRouter>,
  )

describe('AssessmentCell', () => {
  it('draws a coloured bar per reading, positive first, and an empty bar for every other feed', () => {
    expect(protocol && vault).toBeTruthy()
    if (!protocol || !vault) return
    const html = render('bars', { [protocol.id]: 'pos', [vault.id]: 'neg' })
    const positive = html.indexOf(`aria-label="${protocol.name}: Positive"`)
    const negative = html.indexOf(`aria-label="${vault.name}: vaults · Negative"`)
    expect(positive).toBeGreaterThanOrEqual(0)
    expect(negative).toBeGreaterThan(positive)
    expect(html).toContain('class="assess-bar st-pos"')
    expect(html).toContain('class="assess-bar st-neg"')
    expect(html.match(/assess-bar st-none/g)?.length).toBe(feeds.length - 2)
    expect(html).toContain(`href="/protocol/curve/risk/${protocol.id}"`)
    expect(html).not.toContain('<img')
    expect(html).not.toContain('publish nothing')
  })

  it('keeps a failed read as its own bar', () => {
    expect(vault).toBeTruthy()
    if (!vault) return
    const html = render('bars', { [vault.id]: 'error' })
    expect(html).toContain(`aria-label="${vault.name}: vaults · Collection error"`)
    expect(html).toContain('class="assess-bar st-error"')
  })

  it('draws one arc per reading and leaves the feed’s name for the hover', () => {
    expect(protocol).toBeTruthy()
    if (!protocol) return
    const html = render('ring', { [protocol.id]: 'pos' })
    expect(html).toContain(`aria-label="${protocol.name}: Positive"`)
    expect(html).toContain('class="ring"')
    expect(html).toContain('class="st-pos"')
    expect(html.match(/class="st-none"/g)?.length).toBe(feeds.length - 1)
    expect(html).not.toContain('<img')
    expect(html).not.toContain('Grade A')
  })
})

describe('RiskFeedList', () => {
  it('names every feed beside its mark', () => {
    const html = renderToStaticMarkup(<RiskFeedList />)
    for (const feed of feeds) {
      expect(html).toContain(feed.name)
      expect(html).toContain(`source-mark`)
    }
    expect(html).toContain('<img')
  })
})
