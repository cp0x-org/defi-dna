import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { MetricData, ProtocolDetail } from '@defi-dna/data'
import { GovernanceTab } from './GovernanceTab.tsx'

const fetchedAt = '2026-12-02T05:00:00.000Z'
const NOTE = 'Example has no governance: its contracts have no admin keys and cannot be upgraded.'
const SOURCE = 'https://docs.example.com/faq'
const record = (governance?: MetricData): ProtocolDetail => ({
  protocolId: 'example-v1',
  feeds: {},
  metrics: governance ? { governance } : {},
})
const render = (detail: ProtocolDetail) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <GovernanceTab record={detail} />
    </MemoryRouter>,
  )

describe('GovernanceTab without contracts to read', () => {
  it('explains the empty reading with the curated note and links its source', () => {
    const html = render(record({ value: null, note: NOTE, url: SOURCE, fetchedAt }))
    expect(html.split(NOTE)).toHaveLength(2) // shown once, not repeated in the footer
    expect(html).toContain(`href="${SOURCE}"`)
    expect(html).toContain('>Governance documentation<')
    expect(html).not.toContain('No governance contracts are mapped')
    // Nothing was read from a contract, so nothing points at Etherscan or at read facts.
    expect(html).not.toContain('>Etherscan<')
    expect(html).not.toContain('Read Contract')
  })

  it('still says nothing is mapped when there is neither a reading nor a note', () => {
    expect(render(record())).toContain(
      'No governance contracts are mapped for this version; nothing was read.',
    )
  })
})

describe('GovernanceTab header', () => {
  it('labels a curated note as such, with no on-chain label and no data cut', () => {
    const html = render(record({ value: null, note: NOTE, url: SOURCE, fetchedAt }))
    expect(html).toContain('<span class="aside">curated note</span>')
    expect(html).not.toContain('read on-chain')
    expect(html).not.toContain('data cut')
  })

  it('does not call a collection failure a curated note', () => {
    const html = render(
      record({ value: null, note: 'HTTP 503 for https://rpc.example.org', fetchedAt }),
    )
    expect(html).not.toContain('curated note')
    expect(html).not.toContain('read on-chain')
    expect(html).toContain('could not be loaded')
  })

  it('keeps the on-chain label and the data cut when facts were read', () => {
    const html = render(
      record({
        value: 86400,
        updatedAt: '2026-12-02T05:00:00.000Z',
        url: 'https://etherscan.io/address/0x0000000000000000000000000000000000000001',
        note: 'The headline is the delay the timelock enforces before a scheduled action executes, in seconds.',
        extra: { facts: [{ name: 'Executor level 1 delay', value: '86400 s (1 day)' }] },
        fetchedAt,
      }),
    )
    expect(html).toContain('read on-chain · data cut')
    expect(html).toContain('<h2>Governance</h2>')
    expect(html).toContain('Contract → Read Contract')
    expect(html).not.toContain('curated note')
  })
})
