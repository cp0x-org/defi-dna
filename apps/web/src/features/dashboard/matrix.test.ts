import type { Change, IndexBundle, MetricsFile } from '@defi-dna/data'
import { describe, expect, it } from 'vitest'
import {
  EMPTY_QUERY,
  filterChips,
  matrixGroups,
  readQuery,
  withoutFilters,
  writeQuery,
  type MatrixQuery,
} from './matrix.ts'
import { feedName, feeds } from '../../shared/lib/registry.ts'
import {
  buildRows,
  changedWithinDay,
  changesFor,
  coverageCount,
  groupRows,
  groupTone,
  incidentsByDate,
  type Group,
} from './rows.ts'

const NOW = Date.parse('2026-10-11T12:00:00.000Z')
const FETCHED = '2026-10-11T00:00:00.000Z'

/** Rows for real registry ids; every other protocol appears with no data. */
const index: IndexBundle = {
  generatedAt: FETCHED,
  rows: [
    // pigi's own bands as the bundle copied them; DeFiScan states no reading.
    {
      id: 'aave-v3',
      tvl: 10e9,
      feeds: { defiscan: true, pigi: true },
      readings: { pigi: 'negative' },
    },
    { id: 'aave-v4', tvl: 5e9, feeds: {}, readings: {} },
    { id: 'curve', tvl: 20e9, feeds: { defiscan: true } },
    { id: 'lido', tvl: null, feeds: { pigi: true }, readings: { pigi: 'positive' } },
  ],
}
const incident = (date: string) => ({
  date,
  name: 'Example',
  amountUsd: 1,
  classification: 'Exploit',
  technique: 'Example',
  returnedFunds: null,
  source: null,
})
const metrics: MetricsFile = {
  curve: {
    incidents: {
      value: 2,
      fetchedAt: FETCHED,
      extra: { incidents: [incident('2023-07-30'), incident('2024-02-01')] },
    },
  },
  'aave-v3': {
    incidents: { value: 0, fetchedAt: FETCHED },
    governance: {
      value: 86400,
      fetchedAt: FETCHED,
      extra: {
        facts: [{ name: 'Executor level 1 delay', value: '86400 s (1 day)' }],
        bodies: [
          {
            name: 'Protocol Guardian',
            address: '0x2cfe',
            kind: 'multisig',
            threshold: 4,
            signers: 7,
          },
        ],
      },
    },
  },
  'aave-v4': {
    governance: {
      value: 86400,
      fetchedAt: FETCHED,
      extra: {
        facts: [],
        bodies: [
          {
            name: 'Protocol Guardian',
            address: '0x2cfe',
            kind: 'multisig',
            threshold: 4,
            signers: 7,
          },
        ],
      },
    },
  },
  lido: { governance: { value: null, fetchedAt: FETCHED, extra: { facts: [] } } },
}
const changes: Change[] = [
  {
    ts: '2026-09-01T08:00:00.000Z',
    protocolId: 'aave-v3',
    protocolName: 'Aave v3',
    feedId: 'pigi',
    from: 'C 60/100',
    to: 'C 61/100',
  },
  {
    ts: '2026-10-11T08:00:00.000Z',
    protocolId: 'lido',
    protocolName: 'Lido',
    feedId: 'pigi',
    from: null,
    to: 'B 83.64/100',
  },
]
const rows = buildRows(index, { metrics, changes })
const query = (overrides: Partial<MatrixQuery> = {}): MatrixQuery => ({
  ...EMPTY_QUERY,
  ...overrides,
})
const names = (groups: Group[]) => groups.map((group) => group.name)
const ids = (groups: Group[]) => groups.flatMap((group) => group.rows.map((row) => row.protocol.id))

describe('buildRows', () => {
  it('joins incidents and the run log, newest first', () => {
    const curve = rows.find((row) => row.protocol.id === 'curve')
    expect(curve?.incidents).toEqual({ count: 2, latest: incident('2024-02-01') })
    expect(rows.find((row) => row.protocol.id === 'aave-v4')?.incidents).toBeNull()
    expect(rows.find((row) => row.protocol.id === 'lido')?.changes?.map((c) => c.to)).toEqual([
      'B 83.64/100',
    ])
    expect(rows.find((row) => row.protocol.id === 'curve')?.changes).toEqual([])
  })

  it('keeps a run log it does not have apart from a log with no entries', () => {
    const withoutLog = buildRows(index, { metrics })
    expect(withoutLog.every((row) => row.changes === null)).toBe(true)
  })

  it('joins what the governance metric read, and tells "not mapped" from "no timelock"', () => {
    const governance = (id: string) => rows.find((row) => row.protocol.id === id)?.governance
    expect(governance('aave-v3')).toEqual({
      delay: 86400,
      bodies: [
        {
          name: 'Protocol Guardian',
          address: '0x2cfe',
          kind: 'multisig',
          threshold: 4,
          signers: 7,
        },
      ],
      facts: [{ name: 'Executor level 1 delay', value: '86400 s (1 day)' }],
    })
    expect(governance('lido')).toEqual({ delay: null, bodies: [], facts: [] })
    expect(governance('curve')).toBeNull()
    // The group row repeats the reading only when every version shares it.
    const groups = groupRows(rows)
    expect(groups.find((group) => group.key === 'Aave')?.governance?.delay).toBe(86400)
    expect(groups.find((group) => group.key === 'curve')?.governance).toBeNull()
  })

  it('takes each feed’s own reading from the index; data without one is neutral', () => {
    const tones = (id: string) => rows.find((row) => row.protocol.id === id)?.tones
    expect(tones('aave-v3')).toMatchObject({ pigi: 'neg', defiscan: 'inf', philidor: 'none' })
    expect(tones('lido')).toMatchObject({ pigi: 'pos' })
    expect(tones('curve')).toMatchObject({ defiscan: 'inf', pigi: 'none' })
  })

  it('reads a group’s feed tone only when versions with data agree', () => {
    const aave = groupRows(rows).find((group) => group.key === 'Aave')
    expect(aave && groupTone(aave, 'pigi')).toBe('neg')
    expect(aave && groupTone(aave, 'philidor')).toBe('none')
  })
})

describe('changesFor', () => {
  it('picks one protocol’s entries, newest first, whatever order the log is in', () => {
    const later = { ...changes[0], ts: '2026-10-10T08:00:00.000Z', to: 'C 62/100' } as Change
    expect(changesFor([...changes, later], 'aave-v3').map((change) => change.to)).toEqual([
      'C 62/100',
      'C 61/100',
    ])
    expect(changesFor(changes, 'curve')).toEqual([])
  })
})

describe('changedWithinDay', () => {
  it('keeps the moves from the last 24 hours and drops the older ones', () => {
    const lido = rows.find((row) => row.protocol.id === 'lido')
    const aave = rows.find((row) => row.protocol.id === 'aave-v3')
    expect(lido && changedWithinDay(lido, NOW).map((change) => change.to)).toEqual(['B 83.64/100'])
    expect(aave && changedWithinDay(aave, NOW)).toEqual([])
  })
})

describe('coverageCount and incidentsByDate', () => {
  it('counts the versions one feed has data for', () => {
    expect(coverageCount(index.rows, 'pigi')).toBe(2)
    expect(coverageCount(index.rows, 'defiscan')).toBe(2)
    expect(coverageCount(index.rows, 'nope')).toBe(0)
  })

  it('lists DefiLlama’s entries newest first, and nothing for a missing metric', () => {
    expect(incidentsByDate(metrics.curve?.incidents).map((entry) => entry.date)).toEqual([
      '2024-02-01',
      '2023-07-30',
    ])
    expect(incidentsByDate(undefined)).toEqual([])
  })
})

describe('feedName', () => {
  it('names a connected feed and falls back to the id for any other', () => {
    expect(feedName('pigi')).toBe(feeds.find((feed) => feed.id === 'pigi')?.name)
    expect(feedName('gone')).toBe('gone')
  })
})

describe('readQuery and writeQuery', () => {
  it('round-trip a query and leave defaults out of the URL', () => {
    const full = query({
      q: 'aave',
      categories: ['dex', 'lending'],
      tvl: '1b',
      feedsMin: 2,
      has: ['pigi'],
      missing: ['defiscan'],
      incidents: true,
      sort: 'name-asc',
    })
    expect(readQuery(writeQuery(full))).toEqual(full)
    expect(writeQuery(query()).toString()).toBe('')
  })

  it('falls back to the defaults for unknown values in a shared link', () => {
    const stale = new URLSearchParams('sort=constructor&tvl=5m&has=nope&feeds=-1')
    expect(readQuery(stale)).toEqual(query())
    // Retired coverage sort, and a feed that left the registry.
    expect(readQuery(new URLSearchParams('sort=coverage-desc')).sort).toBe('tvl-desc')
    expect(readQuery(new URLSearchParams('sort=feed:gone')).sort).toBe('tvl-desc')
    // Short-lived `feed:<id>` URLs map onto positive-first.
    expect(readQuery(new URLSearchParams('sort=feed:pigi')).sort).toBe('feed-desc:pigi')
  })
})

describe('withoutFilters', () => {
  it('drops every filter and keeps the search and the order', () => {
    const busy = query({
      q: 'aave',
      categories: ['dex'],
      tvl: '1b',
      feedsMin: 2,
      has: ['pigi'],
      missing: ['defiscan'],
      incidents: true,
      sort: 'name-asc',
    })
    expect(withoutFilters(busy)).toEqual(query({ q: 'aave', sort: 'name-asc' }))
  })
})

describe('filterChips', () => {
  it('names each active filter and knows what removing it leaves', () => {
    const chips = filterChips(query({ categories: ['dex'], has: ['pigi'] }))
    expect(chips.map((chip) => chip.label)).toEqual([
      'Category: DEX / AMM',
      'Has data from pigi.finance',
    ])
    expect(chips[1]?.without).toEqual(query({ categories: ['dex'] }))
  })

  it('names a missing-feed filter as no data from that feed', () => {
    const chips = filterChips(query({ missing: ['pigi'] }))
    expect(chips.map((chip) => chip.label)).toEqual(['No data from pigi.finance'])
  })
})

describe('matrixGroups', () => {
  it('nests versions, sums their TVL and puts rows without a figure last', () => {
    const groups = matrixGroups(rows, query())
    expect(names(groups).slice(0, 2)).toEqual(['Curve', 'Aave'])
    const aave = groups.find((group) => group.name === 'Aave')
    expect(aave?.tvl).toBe(15e9)
    expect(aave?.rows.map((row) => row.protocol.id)).toEqual(['aave-v3', 'aave-v4'])
    expect(names(groups).at(-1)).not.toBe('Curve')
    expect(groups.find((group) => group.name === 'Lido')?.tvl).toBeNull()
  })

  it('filters by name, category, TVL and whether a feed has data', () => {
    expect(names(matrixGroups(rows, query({ q: ' AAVE ' })))).toEqual(['Aave'])
    expect(names(matrixGroups(rows, query({ categories: ['dex'], tvl: '1b' })))).toEqual(['Curve'])
    expect(ids(matrixGroups(rows, query({ feedsMin: 2 })))).toEqual(['aave-v3'])
    const pigiOnly = matrixGroups(rows, query({ has: ['pigi'], missing: ['defiscan'] }))
    expect(ids(pigiOnly)).toEqual(['lido'])
  })

  it('filters on DefiLlama incidents', () => {
    expect(ids(matrixGroups(rows, query({ incidents: true })))).toEqual(['curve'])
  })

  it('sorts by name, a feed’s own reading and incidents, and reverses each', () => {
    const byName = names(matrixGroups(rows, query({ q: 'a', sort: 'name-asc' })))
    expect(byName).toEqual([...byName].sort((a, b) => a.localeCompare(b)))
    expect(names(matrixGroups(rows, query({ q: 'a', sort: 'name-desc' })))).toEqual(
      [...byName].reverse(),
    )

    // pigi: Lido positive, Aave negative, Curve no data — reverse puts no data first.
    const byPigi = names(matrixGroups(rows, query({ sort: 'feed-desc:pigi' })))
    expect(byPigi.slice(0, 3)).toEqual(['Lido', 'Aave', 'Curve'])
    const byPigiRev = names(matrixGroups(rows, query({ sort: 'feed-asc:pigi' })))
    expect(byPigiRev.indexOf('Curve')).toBeLessThan(byPigiRev.indexOf('Aave'))
    expect(byPigiRev.indexOf('Aave')).toBeLessThan(byPigiRev.indexOf('Lido'))

    expect(names(matrixGroups(rows, query({ sort: 'incidents-desc' })))[0]).toBe('Curve')
    const byIncAsc = names(matrixGroups(rows, query({ sort: 'incidents-asc' })))
    // Aave recorded 0; Curve recorded 2 — least first puts Aave ahead of Curve.
    expect(byIncAsc.indexOf('Aave')).toBeLessThan(byIncAsc.indexOf('Curve'))

    const smallest = names(matrixGroups(rows, query({ sort: 'tvl-asc' })))
    expect(smallest.slice(0, 2)).toEqual(['Aave', 'Curve'])
  })
})
