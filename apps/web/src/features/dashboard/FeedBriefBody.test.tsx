import type { Feed, FeedBrief } from '@defi-dna/data'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FeedBriefBody } from './FeedReadingCell.tsx'

const base: Feed = {
  id: 'f',
  name: 'Example',
  topic: 'Topic',
  focus: 'Focus',
  assesses: 'protocol',
  homepage: 'https://example.com',
  enabled: true,
}

/** A feed that publishes an overall band and says how it reads. */
const graded: Feed = {
  ...base,
  status: {
    rule: 'Example publishes a colour band: green, yellow or red.',
    match: '·\\s*([a-z]+)\\s*$',
    values: { green: 'positive', yellow: 'neutral', red: 'negative' },
  },
}

/** A feed that grades only the parts of its assessment. */
const sliced: Feed = {
  ...base,
  detailStatus: {
    rule: 'Example grades each slice green, orange or red.',
    match: '^(?:tentative\\s+)?(green|orange|red)\\b',
    values: { green: 'positive', orange: 'neutral', red: 'negative' },
  },
}

const render = (feed: Feed, tone: Parameters<typeof FeedBriefBody>[0]['tone'], brief?: FeedBrief) =>
  renderToStaticMarkup(<FeedBriefBody feed={feed} tone={tone} brief={brief} />)

describe('FeedBriefBody', () => {
  it('gives a graded feed’s overall as published and its parts', () => {
    const html = render(graded, 'neg', {
      value: '47 · red',
      details: [
        { name: 'Trust', value: '50' },
        { name: 'Security', value: '0' },
      ],
    })
    expect(html).toContain('Negative')
    expect(html).toContain('47 · red')
    expect(html).toContain('Trust')
    expect(html).toContain('<b>50</b>')
    // The feed grades only the whole, so no part is coloured.
    expect(html.match(/class="dot/g)?.length).toBe(1)
  })

  it('colours each part by the feed’s own rule and shows no overall of ours', () => {
    const html = render(sliced, 'inf', {
      value: 'Control: orange · Ability to exit: red',
      details: [
        { name: 'Control', value: 'tentative orange' },
        { name: 'Ability to exit', value: 'tentative red' },
      ],
    })
    expect(html).toContain('tentative orange')
    expect(html).toContain('tentative red')
    expect(html).not.toContain('Data available')
    expect(html).not.toContain('Control: orange')
    expect(html.match(/class="dot/g)?.length).toBe(2)
  })

  it('says how many parts the page has beyond the ones quoted', () => {
    const html = render(graded, 'pos', {
      value: '81 · green',
      details: [{ name: 'Trust', value: '90' }],
      more: 4,
    })
    expect(html).toContain('+4 more on the page')
  })

  it('quotes the feed’s own text when it states no scale', () => {
    const html = render(base, 'inf', {
      value: '38 vaults rated',
      summary: 'Philidor scores individual vaults rather than protocols.',
      details: [{ name: 'Aave Ethereum USDC', value: 'Prime 9.04' }],
    })
    expect(html).toContain('Philidor scores individual vaults rather than protocols.')
    expect(html).not.toContain('Prime 9.04')
  })

  it('falls back to the headline when the feed has no text', () => {
    expect(render(base, 'inf', { value: '6 vaults rated' })).toContain('6 vaults rated')
  })

  it('keeps the plain tone label while the bundle has nothing to quote', () => {
    expect(render(graded, 'inf')).toContain('Data available')
  })
})
