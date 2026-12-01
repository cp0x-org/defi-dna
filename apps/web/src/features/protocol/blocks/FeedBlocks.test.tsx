import type { FeedBlock } from '@defi-dna/data'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FeedBlocks } from './FeedBlocks.tsx'

const render = (blocks?: FeedBlock[]) =>
  renderToStaticMarkup(<FeedBlocks blocks={blocks} feedName="DeFiScan" />)

describe('FeedBlocks', () => {
  it('draws nothing for a cell without blocks', () => {
    expect(render()).toBe('')
    expect(render([])).toBe('')
  })

  it('draws the blocks in the order the feed gave them', () => {
    const html = render([
      { type: 'text', title: 'Second', paragraphs: ['b'] },
      { type: 'facts', title: 'First', items: [{ name: 'Listed', value: '3' }] },
    ])
    expect(html.indexOf('Second')).toBeGreaterThan(-1)
    expect(html.indexOf('Second')).toBeLessThan(html.indexOf('First'))
  })

  it('titles facts and findings with the feed’s name unless the block names them', () => {
    const facts: FeedBlock = { type: 'facts', items: [{ name: 'Listed', value: '3' }] }
    expect(render([facts])).toContain('As filed by DeFiScan')
    expect(render([{ ...facts, title: 'Governance' }])).toContain('Governance')
    expect(render([{ ...facts, title: 'Governance' }])).not.toContain('As filed by')
    const findings: FeedBlock = {
      type: 'findings',
      note: 'Across all four deployments.',
      items: [{ title: 'Oracle risk', severity: 'high', category: null, description: 'D' }],
    }
    expect(render([findings])).toContain('Findings reported by DeFiScan')
    expect(render([findings])).toContain('Across all four deployments.')
  })

  describe('bars', () => {
    const bars: FeedBlock = {
      type: 'bars',
      title: 'TVS distribution',
      scale: 'Share of the total value secured, as DeFiScan lists it',
      items: [
        { label: 'aEthWETH', value: 3.79e9, display: '$3.79B · 18.2%' },
        { label: 'aEthUSDT', value: 1.895e9, display: '$1.90B · 9.1%' },
        { label: 'Other', value: 0, display: '$0' },
      ],
    }

    it('says what the bars measure and prints the feed’s own figures', () => {
      const html = render([bars])
      expect(html).toContain('TVS distribution')
      expect(html).toContain('Share of the total value secured, as DeFiScan lists it')
      expect(html).toContain('$3.79B · 18.2%')
    })

    it('draws each bar against the largest in the block, in no colour of its own', () => {
      const widths = [...render([bars]).matchAll(/style="width:([\d.]+)%"/g)].map((m) => m[1])
      expect(widths).toEqual(['100', '50', '0'])
      expect(render([bars])).not.toMatch(/st-(pos|neu|neg)/)
    })

    it('draws against the feed’s own scale when the block names one', () => {
      const html = render([
        {
          type: 'bars',
          scale: 'Pillar values out of 100',
          max: 100,
          items: [
            { label: 'Trust', value: 50, display: '50' },
            { label: 'Liveness', value: 71, display: '71' },
          ],
        },
      ])
      const widths = [...html.matchAll(/style="width:([\d.]+)%"/g)].map((m) => m[1])
      expect(widths).toEqual(['50', '71'])
    })

    it('folds a long list to ten bars but keeps the scale of the whole block', () => {
      const items = Array.from({ length: 12 }, (_, index) => ({
        label: `Bar ${index}`,
        value: index === 11 ? 100 : 10,
        display: '$1',
      }))
      const html = render([{ ...bars, items } as FeedBlock])
      expect(html).toContain('Bar 9')
      expect(html).not.toContain('Bar 10')
      expect(html).toContain('Show all 12 bars')
      // The largest bar is folded away, so the visible ones stay at a tenth of it.
      expect(html).toContain('style="width:10%"')
    })

    it('links a label only to a safe address', () => {
      const html = render([
        {
          ...bars,
          items: [
            { label: 'Safe', value: 1, display: '1', href: 'https://example.com/a' },
            { label: 'Unsafe', value: 1, display: '1', href: 'javascript:alert(1)' },
          ],
        } as FeedBlock,
      ])
      expect(html).toContain('href="https://example.com/a"')
      expect(html).not.toContain('javascript:')
    })
  })

  describe('table', () => {
    const table: FeedBlock = {
      type: 'table',
      title: 'Audits',
      columns: [
        { key: 'author', label: 'Auditor', href: 'url' },
        { key: 'date', label: 'Date' },
        { key: 'tvl', label: 'TVL', format: 'usd' },
      ],
      rows: [
        {
          author: 'OpenZeppelin',
          url: 'https://example.com/a.pdf',
          date: '2021-11',
          tvl: 1_200_000,
        },
        { author: 'Certora', url: null, date: null, tvl: null },
      ],
    }

    it('shows the columns as labelled, links a name to its address and dashes what is missing', () => {
      const html = render([table])
      expect(html).toContain('Audits')
      expect(html).toContain('<th>Auditor</th>')
      expect(html).toContain('href="https://example.com/a.pdf"')
      // Certora has no address, so its name is plain text, and the empty cells are dashes.
      expect(html).not.toContain('>Certora</a>')
      expect(html.match(/—/g)?.length).toBe(2)
    })

    it('formats dollars and right-aligns the numeric column only', () => {
      const html = render([table])
      expect(html).toContain('$1.2M')
      expect(html).toContain('<th class="num">TVL</th>')
      expect(html).toContain('<th>Date</th>')
    })

    it('leaves out a column the feed filled for no row, folded rows included', () => {
      const rows = [
        ...Array.from({ length: 10 }, (_, index) => ({ author: `A${index}`, date: null })),
        { author: 'Late', date: '2022-01' },
      ]
      const html = render([{ ...table, rows } as FeedBlock])
      expect(html).toContain('<th>Date</th>') // filled only in a folded row, still a column
      expect(html).not.toContain('<th class="num">TVL</th>')
      expect(html).toContain('<th>Auditor</th>')
    })

    describe('bar column', () => {
      const scored = (max?: number): FeedBlock => ({
        type: 'table',
        columns: [
          { key: 'name', label: 'Vault' },
          { key: 'score', label: 'Score', format: 'bar', ...(max ? { max } : {}) },
        ],
        rows: [
          { name: 'A', score: 8 },
          { name: 'B', score: 4 },
          { name: 'C', score: null },
        ],
      })

      it('prints the figure as published with a neutral bar against the feed’s own scale', () => {
        const html = render([scored(10)])
        expect(html).toContain('width:80%')
        expect(html).toContain('width:40%')
        expect(html).toContain('<span class="mono">8</span>')
        // The header and cells stay left-aligned; the missing score is a dash with no bar.
        expect(html).toContain('<th>Score</th>')
        expect(html.match(/b-bar-track/g)?.length).toBe(2)
        expect(html.match(/—/g)?.length).toBe(1)
      })

      it('draws against the largest value in the column when the feed names no scale', () => {
        const html = render([scored()])
        expect(html).toContain('width:100%')
        expect(html).toContain('width:50%')
      })

      it('keeps the scale of the whole column when the table folds', () => {
        const rows = [
          ...Array.from({ length: 10 }, (_, index) => ({ name: `N${index}`, score: 2 })),
          { name: 'Big', score: 8 },
        ]
        const html = render([{ ...scored(), rows } as FeedBlock])
        expect(html).toContain('width:25%')
        expect(html).not.toContain('width:100%')
      })
    })

    it('folds a long table to ten rows and offers the rest', () => {
      const rows = Array.from({ length: 12 }, (_, index) => ({ author: `Auditor ${index}` }))
      const html = render([{ ...table, rows } as FeedBlock])
      expect(html).toContain('Auditor 9')
      expect(html).not.toContain('Auditor 10')
      expect(html).toContain('Show all 12 rows')
    })
  })
})
