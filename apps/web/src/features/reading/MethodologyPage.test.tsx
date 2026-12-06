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

describe('methodology page', () => {
  it('is a page of its own at /methodology, linked from the header', () => {
    expect(html).toMatch(/aria-current="page"[^>]*>Methodology</)
    expect(html).toContain('How defidna reads, labels and sources what it shows.')
    // Not the feed registry under another address.
    expect(html).not.toContain('Different lenses.')
  })

  it('says what the site does and does not do, and links the charter', () => {
    for (const heading of [
      'What defidna does',
      'What defidna does not do',
      'Coverage labels',
      'Data provenance',
      'Feeds considered',
      'Corrections',
    ]) {
      expect(html).toContain(`>${heading}</h2>`)
    }
    expect(html).toContain('href="https://github.com/cp0x-org/defi-dna/blob/main/CHARTER.md"')
  })

  it('defines the four coverage labels and names the vault-level feeds from the registry', () => {
    for (const label of ['Covered', 'Partial', 'No data', 'Collection error']) {
      expect(html).toContain(`>${label}<`)
    }
    expect(html).toContain(
      'a feed with nothing for a protocol is shown as “No data”, never as a guess',
    )
    const vaultFeeds = feeds.filter((feed) => feed.enabled && feed.assesses === 'vault')
    expect(vaultFeeds.length).toBeGreaterThan(0)
    for (const feed of vaultFeeds) expect(html).toContain(feed.name)
  })

  it('lists every provenance tag', () => {
    for (const tag of ['feed', 'on-chain', 'DefiLlama', 'dataset', 'curated']) {
      expect(html).toContain(`<code>${tag}</code>`)
    }
  })

  it('accounts for every feed it considered, included or not, with the date checked', () => {
    for (const name of [
      'DeFiScan',
      'DeFiPunk',
      'Credora',
      'Philidor Analytics',
      'pigi.finance',
      'DeFi Scoring',
      'CuratorWatch',
      'Block Analitica',
      'DeFi Sphere',
      'Pharos',
      'DeFi Saver',
      'RiskLayer',
      'Xerberus',
      'Zyfai Risk',
      'LlamaRisk',
    ]) {
      expect(html).toContain(name)
    }
    expect(html).toContain('checked on 2 December 2026')
  })

  it('sends corrections to the README', () => {
    expect(html).toContain('href="https://github.com/cp0x-org/defi-dna#corrections"')
  })
})
