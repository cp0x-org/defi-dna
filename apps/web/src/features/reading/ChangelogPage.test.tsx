import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Change } from '@defi-dna/data'
import { useChangelog } from '../../data/useData.ts'
import { ChangelogPage } from './ChangelogPage.tsx'

vi.mock('../../data/useData.ts', () => ({ useChangelog: vi.fn() }))

const event = (from: string | null, to: string | null, id = 0): Change => ({
  ts: '2026-12-14T20:00:00.000Z',
  protocolId: `protocol-${id}`,
  protocolName: `Protocol ${id}`,
  feedId: 'ethbeat-crops',
  from,
  to,
})

const render = () =>
  renderToStaticMarkup(
    <MemoryRouter>
      <ChangelogPage />
    </MemoryRouter>,
  )

beforeEach(() => {
  vi.mocked(useChangelog).mockReset()
})

describe('the change log', () => {
  it('names rating changes and makes the source status readable without changing its meaning', () => {
    vi.mocked(useChangelog).mockReturnValue({
      data: [event(null, 'Privacy: neutral · fullyTransparent'), event('good', 'warning', 1)],
      error: null,
      retry: vi.fn(),
    })
    const html = render()
    expect(html).toContain('ETHBEAT CROPS')
    expect(html).toContain('first assessment')
    expect(html).toContain('rating changed')
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    expect(text).toContain('Protocol 0 Privacy: neutral · fully transparent')
    expect(text).toContain('Protocol 1 good → warning')
    expect(html).not.toContain('fullyTransparent')
    expect(html).toContain('View data history on GitHub')
  })

  it('reports the complete count while capping the list at 300 entries', () => {
    vi.mocked(useChangelog).mockReturnValue({
      data: Array.from({ length: 1000 }, (_, id) => event('good', 'warning', id)),
      error: null,
      retry: vi.fn(),
    })
    const html = render()
    expect(html).toContain('Latest 300 of 1,000 changes')
    expect(html.match(/class="change-row"/g)).toHaveLength(300)
    expect(html).not.toContain('Protocol 999')
  })

  it('does not invent a count while the log is loading', () => {
    vi.mocked(useChangelog).mockReturnValue({ data: null, error: null, retry: vi.fn() })
    const html = render()
    expect(html).toContain('Latest changes')
    expect(html).toContain('class="loading-track"')
    expect(html).not.toContain('count-badge')
  })
})
