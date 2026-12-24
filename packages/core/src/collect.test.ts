import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bundle } from './bundle.ts'
import { collect } from './collect.ts'
import type { Registry } from './registry.ts'
import type {
  Change,
  Feed,
  FeedAdapter,
  FeedResult,
  Metric,
  MetricAdapter,
  MetricsFile,
  ProtocolRecord,
  RunStatus,
} from './types.ts'

/**
 * The collector over a fake registry in a temporary data directory. These are
 * the charter's guarantees as tests: none is not error, a failed read keeps
 * the previous value, a record changes only when a feed's content does.
 */
let dir: string
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'defi-dna-'))
})
afterEach(() => fs.rm(dir, { recursive: true, force: true }))

const protocols = [
  { id: 'p1', name: 'P1', category: 'lending' },
  { id: 'p2', name: 'P2', category: 'dex' },
]
const feed = (id: string): Feed => ({
  id,
  name: id.toUpperCase(),
  topic: 'Topic',
  focus: 'Focus.',
  assesses: 'protocol',
  homepage: 'https://example.com',
  enabled: true,
})
const metric = (id: string): Metric => ({ id, name: id, homepage: 'https://example.com' })

/** A feed that answers per protocol id; `undefined` means "not covered". */
const answering = (
  id: string,
  answers: Record<string, FeedResult | (() => never)>,
  extra: Partial<FeedAdapter> = {},
) => ({
  feed: feed(id),
  mapping: {},
  adapter: {
    id,
    ...extra,
    collect: async ({ protocol }) => {
      const answer = answers[protocol.id]
      if (typeof answer === 'function') answer()
      return answer ?? null
    },
  } as FeedAdapter,
})

const registry = (
  feeds: Registry['feeds'],
  metrics: Registry['metrics'] = [],
  disabledFeeds: string[] = [],
): Registry => ({ protocols, feeds, metrics, disabledFeeds })

const run = (reg: Registry, options: Parameters<typeof collect>[0] = {}) =>
  collect({ dataDir: dir, registry: reg, print: () => {}, ...options })

const read = async <T>(file: string): Promise<T> =>
  JSON.parse(await fs.readFile(path.join(dir, file), 'utf8')) as T
const record = (id: string) => read<ProtocolRecord>(`protocols/${id}.json`)

const A: FeedResult = { value: 'A', url: 'https://example.com/p1' }
const B: FeedResult = { value: 'B', url: 'https://example.com/p1' }
const boom = () => {
  throw new Error('boom')
}

describe('collect', () => {
  it('stores a value as ok, nothing as none, and logs the first value', async () => {
    const summary = await run(registry([answering('f1', { p1: A })]))
    expect(summary.failures).toEqual([])
    expect((await record('p1')).feeds['f1']).toMatchObject({ status: 'ok', value: 'A' })
    expect((await record('p2')).feeds['f1']).toMatchObject({
      status: 'none',
      note: 'F1 has no data for P2.',
    })
    expect(await read<Change[]>('changelog.json')).toMatchObject([
      { protocolId: 'p1', feedId: 'f1', from: null, to: 'A' },
    ])
    const status = await read<RunStatus>('status.json')
    expect(status.sources['f1']?.lastOkAt).toBe(status.generatedAt)
  })

  it('keeps the previous value when a read fails and counts the failure once per cell', async () => {
    await run(registry([answering('f1', { p1: A })]))
    const first = (await record('p1')).feeds['f1']
    const summary = await run(registry([answering('f1', { p1: boom, p2: boom })]))
    // Protocols run in parallel, so the failures arrive in completion order.
    expect([...summary.failures].sort((a, b) => a.protocol!.localeCompare(b.protocol!))).toEqual([
      { source: 'f1', protocol: 'p1', message: 'boom' },
      { source: 'f1', protocol: 'p2', message: 'boom' },
    ])
    const cell = (await record('p1')).feeds['f1']
    expect(cell).toEqual(first) // value, status and since all kept
    expect((await read<RunStatus>('status.json')).sources['f1']).toMatchObject({
      lastOkAt: first?.since,
      // The ids, sorted, say which cells to look at; each cell keeps its own error text.
      note: '2 of 2 protocols could not be read: p1, p2.',
    })
    expect(await read<Change[]>('changelog.json')).toHaveLength(1)
  })

  it('keeps the source’s own words where it failed: in the status of a skipped source and in a cell', async () => {
    const unavailable = () => {
      throw new Error('HTTP 503 for https://api.example.com/ratings')
    }
    await run(registry([answering('f1', { p1: A }, { prepare: async () => unavailable() })]))
    expect((await read<RunStatus>('status.json')).sources['f1']?.note).toBe(
      'HTTP 503 for https://api.example.com/ratings',
    )

    const broken = () => {
      throw new Error('HTTP 500 for https://api.example.com/p1')
    }
    await run(registry([answering('f2', { p1: broken })]))
    expect((await record('p1')).feeds['f2']).toMatchObject({
      status: 'error',
      note: 'HTTP 500 for https://api.example.com/p1',
    })
  })

  it('skips the whole column when prepare() fails or a secret is missing', async () => {
    await run(registry([answering('f1', { p1: A })]))
    const failing = registry([answering('f1', { p1: B }, { prepare: async () => boom() })])
    expect((await run(failing)).failures).toEqual([
      { source: 'f1', protocol: null, message: 'boom' },
    ])
    expect((await record('p1')).feeds['f1']?.value).toBe('A')

    const keyed = registry([answering('f1', { p1: B }, { secrets: ['DEFI_DNA_TEST_NOPE'] })])
    expect((await run(keyed)).failures).toEqual([
      { source: 'f1', protocol: null, message: 'DEFI_DNA_TEST_NOPE is not set' },
    ])
    expect((await record('p1')).feeds['f1']?.value).toBe('A')
    // Offline, a secret is never needed: the adapter runs from the cache.
    expect((await run(keyed, { offline: true })).failures).toEqual([])
    expect((await record('p1')).feeds['f1']?.value).toBe('B')
  })

  it('moves since only when the content changes, whatever the key order', async () => {
    const first = await run(registry([answering('f1', { p1: A })]))
    const before = (await record('p1')).feeds['f1']
    await run(registry([answering('f1', { p1: { url: A.url, value: 'A' } })]))
    expect((await record('p1')).feeds['f1']).toEqual(before)
    expect(await read<Change[]>('changelog.json')).toHaveLength(1)

    const third = await run(registry([answering('f1', { p1: B })]))
    const after = (await record('p1')).feeds['f1']
    // Stamped with this run's time; two runs may share a millisecond, so compare to the run.
    expect(after?.since).toBe((await read<RunStatus>('status.json')).generatedAt)
    expect(third.changes).toMatchObject([{ from: 'A', to: 'B' }])
    expect(first.changes).toHaveLength(1)
    expect((await read<Change[]>('changelog.json')).map((c) => c.to)).toEqual(['B', 'A'])
  })

  it('leaves the columns a partial run did not visit untouched', async () => {
    const tvl: { metric: Metric; adapter: MetricAdapter; mapping: Record<string, string[]> } = {
      metric: metric('tvl'),
      mapping: {},
      adapter: {
        id: 'tvl',
        collect: async ({ protocol }) => ({ value: protocol.id === 'p1' ? 5 : null }),
      },
    }
    await run(registry([answering('f1', { p1: A })], [tvl]))
    const untouchable = registry([answering('f1', { p1: boom, p2: boom })], [tvl])
    const summary = await run(untouchable, { sources: ['tvl'] })
    expect(summary.failures).toEqual([])
    expect((await record('p1')).feeds['f1']?.value).toBe('A')
    expect((await read<MetricsFile>('metrics.json'))['p1']?.['tvl']?.value).toBe(5)
  })

  it('keeps the cells of a disabled feed and drops those of a removed one', async () => {
    await run(registry([answering('f1', { p1: A }), answering('f2', { p1: B })]))
    await run(registry([answering('f1', { p1: A })], [], ['f2']))
    expect(Object.keys((await record('p1')).feeds)).toEqual(['f1', 'f2'])
    await run(registry([answering('f1', { p1: A })]))
    expect(Object.keys((await record('p1')).feeds)).toEqual(['f1'])
  })

  it('rejects output the schema does not allow and keeps the previous value', async () => {
    await run(registry([answering('f1', { p1: A })]))
    const wrong = registry([answering('f1', { p1: { value: 42 } as unknown as FeedResult })])
    const summary = await run(wrong)
    expect(summary.failures[0]?.message).toContain('does not match the schema')
    expect((await record('p1')).feeds['f1']?.value).toBe('A')
  })
})

describe('bundle', () => {
  it('joins coverage, TVL and the run status into index.json', async () => {
    const tvl: { metric: Metric; adapter: MetricAdapter; mapping: Record<string, string[]> } = {
      metric: metric('tvl'),
      mapping: {},
      adapter: {
        id: 'tvl',
        collect: async ({ protocol }) => ({ value: protocol.id === 'p1' ? 5 : null }),
      },
    }
    // f2 states how its scale reads; f1 does not, so it never gets a reading.
    const graded = answering('f2', {
      p1: { ...A, value: 'Band C · 12' },
      p2: { ...A, value: 'Band X' },
    })
    graded.feed.status = {
      rule: 'F2 grades A to C, as its methodology describes.',
      match: '^Band ([A-C])',
      values: { a: 'positive', b: 'neutral', c: 'negative' },
    }
    const reg = registry([answering('f1', { p1: A }), graded], [tvl])
    await run(reg)
    const web = path.join(dir, 'web')
    const { bundle: index } = await bundle({ dataDir: dir, webDir: web, registry: reg })
    expect(index.rows).toEqual([
      {
        id: 'p1',
        tvl: 5,
        feeds: { f1: true, f2: true },
        readings: { f2: 'negative' },
        // The tip quotes each feed's own headline, under that feed's id.
        briefs: { f1: { value: 'A' }, f2: { value: 'Band C · 12' } },
      },
      {
        id: 'p2',
        tvl: null,
        feeds: { f1: false, f2: true },
        readings: {},
        briefs: { f2: { value: 'Band X' } },
      },
    ])
    expect(index.sources?.['f1']?.lastOkAt).toBe(index.generatedAt)
    expect((await fs.readdir(web)).sort()).toEqual([
      'changelog.json',
      'index.json',
      'llms-full.txt',
      'manifest.json',
      'metrics.json',
      'objects',
      'protocols',
    ])
  })

  it('names the feeds whose read failed with nothing to keep, so the dashboard does not call them uncovered', async () => {
    const broken = () => {
      throw new Error('HTTP 500 for https://api.example.com/p1')
    }
    const reg = registry([answering('f1', { p1: broken, p2: A })])
    await run(reg)
    const { bundle: index } = await bundle({
      dataDir: dir,
      webDir: path.join(dir, 'web'),
      registry: reg,
    })
    const p1 = index.rows.find((row) => row.id === 'p1')
    const p2 = index.rows.find((row) => row.id === 'p2')
    expect(p1).toMatchObject({ feeds: { f1: false }, errors: ['f1'] })
    // No empty structures: a row without a failed feed has no errors field at all.
    expect(p2?.feeds).toEqual({ f1: true })
    expect(p2).not.toHaveProperty('errors')
  })
})

describe('collector snapshot integrity', () => {
  it.each(['status.json', 'changelog.json', 'protocols/p2.json'])(
    'rejects broken %s before changing any input',
    async (file) => {
      await run(registry([answering('f1', { p1: A })]))
      const damaged = path.join(dir, file)
      const previous = await fs.readFile(damaged)
      const old = await fs.readFile(path.join(dir, 'protocols/p1.json'))
      await fs.writeFile(damaged, 'null')
      const next = registry([answering('f1', { p1: B })])
      await expect(run(next)).rejects.toThrow()
      await new Promise<void>((resolve) => setImmediate(resolve))
      expect(await fs.readFile(path.join(dir, 'protocols/p1.json'))).toEqual(old)
      await fs.writeFile(damaged, previous)
      const retried = await run(next)
      expect(retried.changes).toContainEqual(
        expect.objectContaining({ protocolId: 'p1', from: 'A', to: 'B' }),
      )
      expect((await run(next)).changes).toHaveLength(0)
    },
  )

  it('keeps the stored history and disabled cells for a verified case rename', async () => {
    await run(registry([answering('f1', { p1: A }), answering('f2', { p1: B })]))
    const from = await record('p1')
    const next = registry([answering('f1', { P1: B }), answering('f2', {})])
    next.protocols = protocols.map((p) => (p.id === 'p1' ? { ...p, id: 'P1' } : p))
    const result = await run(next, { sources: ['f1'] })
    expect(result.changes).toContainEqual(
      expect.objectContaining({ protocolId: 'P1', from: 'A', to: 'B' }),
    )
    expect((await record('P1')).feeds.f2).toEqual(from.feeds.f2)
    expect((await fs.readdir(path.join(dir, 'protocols'))).sort()).toEqual(['P1.json', 'p2.json'])
    await fs.writeFile(
      path.join(dir, 'protocols/P1.json'),
      JSON.stringify({ ...from, protocolId: 'other' }),
    )
    await expect(run(next)).rejects.toThrow()
  })

  it('keeps unselected source timestamps from a release with only an index', async () => {
    const reg = registry([answering('f1', { p1: A }), answering('f2', { p2: B })])
    const stamp = '2021-01-01T00:00:00.000Z'
    const sources = { f2: { lastRunAt: stamp, lastOkAt: stamp } }
    await fs.writeFile(
      path.join(dir, 'index.json'),
      JSON.stringify({ generatedAt: stamp, sources, rows: [] }),
    )
    await run(reg, { sources: ['f1'] })
    const result = await bundle({ dataDir: dir, webDir: path.join(dir, 'web'), registry: reg })
    expect(result.bundle.sources?.f2).toEqual(sources.f2)
    expect((await read<RunStatus>('status.json')).sources.f2).toEqual(sources.f2)
  })
})

it('keeps the published metric byte order when validating an unchanged input', async () => {
  const web = path.join(dir, 'web')
  const metrics = { p2: {}, p1: {} }
  const raw = JSON.stringify(metrics, null, 2) + '\n'
  await fs.writeFile(path.join(dir, 'metrics.json'), raw)
  await bundle({ registry: registry([]), dataDir: dir, webDir: web })
  expect(await fs.readFile(path.join(web, 'metrics.json'), 'utf8')).toBe(raw)
})

it('finishes a committed update and attempts every backup cleanup', async () => {
  await run(registry([answering('f1', { p1: A })]))
  const remove = fs.rm
  let backups = 0
  const cleanup = vi.spyOn(fs, 'rm').mockImplementation(async (file, options) => {
    if (String(file).endsWith('.bak') && ++backups === 1) throw Error('busy')
    await remove(file, options)
  })
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
  try {
    const next = registry([answering('f1', { p1: B })])
    const update = await run(next)
    expect(update.changes).toMatchObject([{ protocolId: 'p1', from: 'A', to: 'B' }])
    expect(backups).toBeGreaterThan(1)
    expect(warning).toHaveBeenCalledTimes(1)
    expect((await record('p1')).feeds.f1?.value).toBe('B')
    expect((await run(next)).changes).toHaveLength(0)
  } finally {
    cleanup.mockRestore()
    warning.mockRestore()
  }
})

it('keeps history visible after a case rename without inventing a change', async () => {
  const first = await run(registry([answering('f1', { p1: A })]))
  const old = first.changes[0]!
  const retired = { ...old, protocolId: 'removed' }
  await fs.writeFile(path.join(dir, 'changelog.json'), JSON.stringify([old, retired]))
  const reg = registry([answering('f1', { P1: A })])
  reg.protocols = protocols.map((p) => (p.id === 'p1' ? { ...p, id: 'P1' } : p))
  const web = path.join(dir, 'web')
  await bundle({ registry: reg, dataDir: dir, webDir: web })
  const expected = [{ ...old, protocolId: 'P1' }, retired]
  expect(await read<Change[]>('web/changelog.json')).toEqual(expected)
  expect((await run(reg)).changes).toHaveLength(0)
  expect(await read<Change[]>('changelog.json')).toEqual(expected)
})

it.each(['since', 'fetchedAt'])('does not publish a bad stored %s', async (field) => {
  const reg = registry([answering('f1', { p1: { ...A, updatedAt: 'as reported' } })])
  await run(reg)
  const web = path.join(dir, 'web')
  await bundle({ registry: reg, dataDir: dir, webDir: web })
  expect((await record('p1')).feeds.f1?.updatedAt).toBe('as reported')
  const previous = await fs.readFile(path.join(web, 'manifest.json'))
  if (field === 'since') {
    const row = await record('p1')
    row.feeds.f1!.since = ''
    await fs.writeFile(path.join(dir, 'protocols/p1.json'), JSON.stringify(row))
  } else {
    await fs.writeFile(
      path.join(dir, 'metrics.json'),
      JSON.stringify({ p1: { tvl: { value: 1, fetchedAt: 'not a timestamp' } } }),
    )
  }
  await expect(bundle({ registry: reg, dataDir: dir, webDir: web })).rejects.toThrow()
  await expect(run(reg)).rejects.toThrow()
  expect(await fs.readFile(path.join(web, 'manifest.json'))).toEqual(previous)
})

it('rekeys the stored record during a partial refresh without fetching the renamed protocol', async () => {
  await run(registry([answering('f1', { p1: A })]))
  const before = await record('p1')
  const reg = registry([answering('f1', { P1: boom, p2: B })])
  reg.protocols = protocols.map((p) => (p.id === 'p1' ? { ...p, id: 'P1' } : p))
  const result = await run(reg, { protocols: ['p2'] })
  expect(result.failures).toHaveLength(0)
  expect(result.records.map((row) => row.protocolId)).toEqual(['p2'])
  expect((await fs.readdir(path.join(dir, 'protocols'))).sort()).toEqual(['P1.json', 'p2.json'])
  expect(await record('P1')).toEqual({ ...before, protocolId: 'P1' })
  expect((await read<Change[]>('changelog.json')).some((row) => row.protocolId === 'p1')).toBe(
    false,
  )
})
