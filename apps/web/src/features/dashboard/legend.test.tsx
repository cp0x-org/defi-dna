import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { protocols } from '../../shared/lib/registry.ts'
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

describe('dashboard counts', () => {
  it('counts version rows in the result counter', () => {
    const filtered = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/?feeds=1']}>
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
    expect(filtered).toContain(
      `Showing <strong>0</strong> of ${protocols.length} protocol versions`,
    )
  })
})

describe('dashboard legend', () => {
  it('names the grey dot as no data', () => {
    expect(html).toContain('No data')
    expect(html).toContain('“No data” means the feed has not covered the version')
  })

  it('shows the dot of a collection error, now that the dashboard can tell it from a gap', () => {
    expect(html).toContain('class="dot st-error"')
    expect(html).toContain('Collection error')
  })

  it('does not repeat feed names already available in the table controls', () => {
    expect(html).not.toContain('Feed columns')
  })

  it('shows the half dot of partial coverage and says what it means', () => {
    expect(html).toContain('class="dot st-neu partial"')
    expect(html).toContain('Partial')
    expect(html).toContain('A half dot means the feed assesses vaults, not the protocol itself.')
  })
})
