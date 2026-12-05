import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { DashboardPage } from './DashboardPage.tsx'

const html = renderToStaticMarkup(
  <MemoryRouter>
    <DashboardPage
      index={{
        generatedAt: '2026-10-11T00:00:00.000Z',
        rows: [{ id: 'curve', tvl: 2e9, feeds: {} }],
      }}
      error={null}
      onRetry={() => {}}
    />
  </MemoryRouter>,
)

describe('dashboard legend', () => {
  it('names the grey dot as not yet covered', () => {
    expect(html).toContain('Not yet covered')
    expect(html).toContain('“Not yet covered” means the feed has not covered the version')
  })

  it('shows the dot of a collection error, now that the dashboard can tell it from a gap', () => {
    expect(html).toContain('class="dot st-error"')
    expect(html).toContain('Collection error')
  })

  it('shows the half dot of partial coverage and says what it means', () => {
    expect(html).toContain('class="dot st-neu partial"')
    expect(html).toContain('Partial')
    expect(html).toContain(
      'a half dot marks partial coverage: the feed rates individual vaults of the version, not the version itself',
    )
  })
})
