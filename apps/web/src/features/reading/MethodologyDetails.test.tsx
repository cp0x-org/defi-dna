import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { App } from '../../app/App.tsx'
import { feeds } from '../../shared/lib/registry.ts'

const html = renderToStaticMarkup(
  <MemoryRouter initialEntries={['/methodology']}>
    <App />
  </MemoryRouter>,
)

describe('methodology page details', () => {
  it('promises an assessment date only where the feed gives one', () => {
    expect(html).toContain('the date of its assessment where the feed gives one')
    expect(html).not.toContain('with a link to the feed and the date of its assessment.')
  })

  it('says that a vault-level headline is our count, not the feed’s words', () => {
    expect(html).toContain('the headline is our count of the vaults it rates')
  })

  it('limits the vault-count statement to the feeds that rate only vaults', () => {
    const names = feeds
      .filter((feed) => feed.enabled && feed.assesses === 'vault')
      .map((feed) => feed.name)
      .join(' and ')
    expect(html).toContain(
      `For a feed that rates only individual vaults (${names}), the headline is our count of the vaults it rates`,
    )
    expect(html).toContain(
      `For a feed that rates only vaults (${names}), the headline is our count of the vaults it rates.`,
    )
  })

  it('describes a collection error the way the dashboard now shows it', () => {
    expect(html).toContain('We could not read the feed, and there is no earlier value to show.')
    expect(html).toContain(
      'Where an earlier value exists it stays in the cell until a read succeeds.',
    )
  })

  it('lets a keyboard reach every table that scrolls sideways', () => {
    const wrappers = html.match(/<div[^>]*class="matrix-scroll[^"]*"[^>]*>/g) ?? []
    expect(wrappers.length).toBeGreaterThanOrEqual(3)
    for (const wrapper of wrappers) {
      expect(wrapper).toContain('tabindex="0"')
      expect(wrapper).toMatch(/aria-label="[^"]+"/)
    }
  })

  it('keeps old links to the corrections section working', () => {
    expect(html).toContain('id="corrections"')
    expect(html).toContain('id="contribute"')
  })
})
