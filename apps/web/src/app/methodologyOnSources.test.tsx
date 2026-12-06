import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { App } from './App.tsx'
import { NAV, pageTitle } from './routes.ts'
import { feeds } from '../shared/lib/registry.ts'

const render = (path: string) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )

describe('methodology on the Risk feeds page', () => {
  it('has no header entry and no page of its own', () => {
    expect(NAV.map((entry) => entry.to)).not.toContain('/methodology')
    expect(NAV.map((entry) => entry.label)).not.toContain('Methodology')
    expect(pageTitle('/methodology')).toBeUndefined()
    const html = render('/methodology')
    expect(html).not.toContain('How defidna reads, labels and sources what it shows.')
    expect(html).not.toMatch(/>Methodology</)
  })

  it('keeps the Risk feeds page and its corrections anchor', () => {
    const html = render('/sources')
    expect(html).toContain('Different lenses.')
    expect(html).toContain('id="contribute"')
  })
})

/** The part of the Risk feeds page that belongs to one feed: from its anchor to the next one. */
const feedSection = (html: string, id: string) => {
  const start = html.indexOf(`id="feed-${id}"`)
  if (start < 0) throw new Error(`no section for ${id}`)
  const next = html.slice(start + 1).search(/id="(feed-[a-z0-9-]+|contribute)"/)
  return next < 0 ? html.slice(start) : html.slice(start, start + 1 + next)
}

describe('the Risk feeds page as the methodology', () => {
  const html = render('/sources')

  it('says that a feed rating only vaults is shown as our count of its vaults, the others verbatim', () => {
    const vaultOnly = feeds.filter((feed) => feed.assesses === 'vault')
    expect(vaultOnly.length).toBeGreaterThan(0)
    for (const feed of feeds) {
      const section = feedSection(html, feed.id)
      if (feed.assesses === 'vault') {
        expect(section).toContain(
          'Our count of the vaults it rates; up to 100 of their ratings verbatim, with the feed’s own date and a link, and the rest at the source',
        )
      } else {
        expect(section).toContain('Verbatim, with the feed’s own date and a link')
        expect(section).not.toContain('Our count of the vaults it rates')
      }
    }
  })

  it('answers the old corrections anchor on the corrections heading, adding no element to the section', () => {
    expect(html).toContain('id="contribute"')
    expect(html).toContain('<h2 id="corrections" tabindex="-1">Corrections are pull requests.</h2>')
    expect(html).not.toMatch(/<span[^>]*id="corrections"/)
  })
})
