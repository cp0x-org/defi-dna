import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fakeContext } from '@defi-dna/core/testing'
import { normalizeMapping, type Mapping, type MetricResult, type Protocol } from '@defi-dna/core'
import { describe, expect, it } from 'vitest'
import mappingFile from './mapping.json' with { type: 'json' }
import review from './review.json' with { type: 'json' }
import adapter, { RECORD, readDataset, type Prepared } from './index.ts'

/*
 * Fixtures are trimmed from the real responses (fetched 2026-11-29): the
 * Zenodo record of v1.0, keeping the two data files of its file list, and 12
 * of the dataset's 135 incidents, unchanged, with `record_count` and
 * `total_lost_usd` recomputed for the 12. The record's size and checksum of
 * the JSON file are replaced by those of the trimmed file, as Zenodo would
 * state them for it.
 */
const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')
const DATA = `${RECORD}/files/ack3-h1-2026-defi-incidents-v1.0.json/content`

type Json = Record<string, unknown>
const md5 = (text: string) => `md5:${createHash('md5').update(text, 'utf8').digest('hex')}`

/** The record and the data file, with the record stating `text`'s real size and checksum. */
function responses(
  text: string = fixture('dataset.json'),
  edit: (record: Json) => void = () => {},
): Record<string, unknown> {
  const record = JSON.parse(fixture('record.json')) as Json & { files: Json[] }
  for (const file of record.files) {
    if (String(file.key).endsWith('.json')) {
      file.size = Buffer.byteLength(text, 'utf8')
      file.checksum = md5(text)
    }
  }
  edit(record)
  return { [RECORD]: record, [DATA]: text }
}

/** The fixture dataset with `change` applied, re-serialized. */
const dataset = (change: (data: Json & { incidents: Json[] }) => void): string => {
  const data = JSON.parse(fixture('dataset.json')) as Json & { incidents: Json[] }
  change(data)
  return JSON.stringify(data, null, 2)
}

const protocol = (id: string): Protocol => ({ id, name: id, category: 'test' })

async function run(
  mapping: Mapping,
  ids: string[],
  serve: Record<string, unknown> = responses(),
): Promise<{ results: Record<string, MetricResult | null>; logs: string[]; requests: string[] }> {
  const ctx = fakeContext(serve, { mapping })
  const logs: string[] = []
  ctx.log = (line: string) => logs.push(line)
  const prepared: Prepared = await adapter.prepare!(ctx)
  const results: Record<string, MetricResult | null> = {}
  for (const id of ids)
    results[id] = await adapter.collect({ protocol: protocol(id), ctx, prepared })
  return { results, logs, requests: ctx.requests }
}

const incidentsOf = (result: MetricResult | null | undefined) => result?.extra?.incidents ?? []

describe('ack3 incident dataset', () => {
  it('reads the v1.0 version record, never the concept record, and keeps the native ids', async () => {
    const { results, requests, logs } = await run({ 'aave-v3': ['H027'] }, ['aave-v3'])
    expect(requests).toEqual([RECORD, DATA])
    expect(logs[0]).toBe(
      'version 1.0, published 2026-07-24, generated 2026-07-01: 12 incidents dated 2026-01-01 to 2026-06-29',
    )
    const result = results['aave-v3']
    expect(result?.value).toBe(1)
    expect(result?.url).toBe('https://doi.org/10.5281/zenodo.21906487')
    // The source's publication date, never our collection time.
    expect(result?.updatedAt).toBe('2026-07-24')
    expect(result?.note).toContain('not a live feed')
    expect(result?.note).toContain('version 1.0, published 2026-07-24')
    expect(result?.note).toContain('dated 2026-01-01 to 2026-06-29')
    expect(incidentsOf(result)).toEqual([
      {
        id: 'H027',
        date: '2026-03-10',
        name: 'Aave V3',
        amountUsd: 862_000,
        classification:
          'CAPO Oracle Misconfiguration (configuration error by Chaos Labs risk oracle operator; not a deliberate external exploit)',
        returnedFunds: null,
        source:
          'https://governance.aave.com/t/post-mortem-exchange-rate-misallignment-on-wsteth-core-and-prime-instances/24269',
        details: [
          { name: 'ack3 id', value: 'H027' },
          { name: 'Chains', value: 'Ethereum' },
          { name: 'Verification', value: 'confirmed' },
          { name: 'Independent sources', value: '4' },
        ],
      },
    ])
  })

  it('keeps a null loss null, leaves out long descriptions and keeps ids that are not H-numbered', async () => {
    const { results } = await run({ a: ['H032'], b: ['H133'] }, ['a', 'b'])
    expect(incidentsOf(results.a)[0]).toMatchObject({ id: 'H032', name: 'Neutrl', amountUsd: null })
    const long = incidentsOf(results.b)[0]
    expect(long?.classification).toBe('')
    expect(long?.details).toContainEqual({ name: 'Chains', value: 'Ethereum, Base' })

    // C-TAC is on TON and TAC in the release; give it Ethereum so it can be stored at all.
    const tac = await run(
      { t: ['C-TAC'] },
      ['t'],
      responses(
        dataset((data) => {
          data.incidents.find((item) => item.id === 'C-TAC')!.chains = ['Ethereum', 'TAC']
        }),
      ),
    )
    expect(incidentsOf(tac.results.t)[0]?.id).toBe('C-TAC')
  })

  it('links the protocol’s own report first, skips posts on X, and stores null with no reference', async () => {
    const { results } = await run(
      { cow: ['H148'], fluid: ['H096'], none: ['H107'], xonly: ['H031'] },
      ['cow', 'fluid', 'none', 'xonly'],
      responses(
        dataset((data) => {
          data.incidents.find((item) => item.id === 'H107')!.sources = []
          data.incidents.find((item) => item.id === 'H031')!.sources = [
            { publisher: 'X', kind: 'x', url: 'https://x.com/someone/status/1' },
          ]
        }),
      ),
    )
    // CoW's own post-mortem is on X: the first open link stands in for it.
    expect(incidentsOf(results.cow)[0]?.source).toBe(
      'https://www.theblock.co/post/397432/cow-swap-pauses-protocol-amid-domain-hijacking',
    )
    expect(incidentsOf(results.fluid)[0]?.source).toBe(
      'https://www.bitget.com/amp/news/detail/12560605437313',
    )
    expect(incidentsOf(results.none)[0]?.source).toBeNull()
    expect(incidentsOf(results.xonly)[0]?.source).toBe('https://x.com/someone/status/1')
  })

  it('gives null to an unmapped protocol and an error to a mapping that names nothing', async () => {
    const { results, logs } = await run({ 'aave-v3': ['H027'] }, ['uniswap-v4'])
    expect(results['uniswap-v4']).toBeNull()
    expect(logs.some((line) => line.includes('matches no incident'))).toBe(false)

    const ctx = fakeContext(responses(), { mapping: { curve: ['H999'] } })
    const logged: string[] = []
    ctx.log = (line: string) => logged.push(line)
    const prepared = await adapter.prepare!(ctx)
    expect(logged).toContain('mapping.json: curve → H999 matches no incident')
    await expect(adapter.collect({ protocol: protocol('curve'), ctx, prepared })).rejects.toThrow(
      'the dataset has no such id',
    )
  })

  it('refuses an incident mapped to an Ethereum row that ack3 lists on other chains', async () => {
    const ctx = fakeContext(responses(), { mapping: { zerox: ['H142'] } })
    const prepared = await adapter.prepare!(ctx)
    await expect(adapter.collect({ protocol: protocol('zerox'), ctx, prepared })).rejects.toThrow(
      'ack3 lists it on Base, BSC, Arbitrum, not Ethereum',
    )
  })

  it('accepts only version 1.0 under CC BY 4.0', async () => {
    const prepare = (serve: Record<string, unknown>) => adapter.prepare!(fakeContext(serve))
    await expect(
      prepare(responses(undefined, (record) => ((record.metadata as Json).version = '2.0'))),
    ).rejects.toThrow('only 1.0 is approved')
    await expect(
      prepare(
        responses(
          undefined,
          (record) => ((record.metadata as Json).license = { id: 'cc-by-nc-4.0' }),
        ),
      ),
    ).rejects.toThrow('not cc-by-4.0')
    await expect(prepare(responses(dataset((data) => (data.version = '2.0'))))).rejects.toThrow(
      'version is 2.0, not 1.0',
    )
    await expect(
      prepare(
        responses(undefined, (record) => {
          record.files = (record.files as Json[]).filter((file) =>
            String(file.key).endsWith('.csv'),
          )
        }),
      ),
    ).rejects.toThrow('lists no ack3-h1-2026-defi-incidents-v1.0.json')
  })

  it('refuses a truncated or altered download, and a source that cannot be read', async () => {
    const text = fixture('dataset.json')
    const prepare = (serve: Record<string, unknown>) => adapter.prepare!(fakeContext(serve))
    const truncated = { ...responses(text), [DATA]: text.slice(0, 2000) }
    await expect(prepare(truncated)).rejects.toThrow('Zenodo states')
    const altered = { ...responses(text), [DATA]: text.replace('862000', '862001') }
    await expect(prepare(altered)).rejects.toThrow('Zenodo states')
    await expect(prepare({ [RECORD]: null })).rejects.toThrow('404')
    await expect(prepare({ ...responses(text), [DATA]: null })).rejects.toThrow('404')
  })

  it('validates the dataset against its codebook', () => {
    const base = () => JSON.parse(fixture('dataset.json')) as Json & { incidents: Json[] }
    expect(readDataset(base()).incidents).toHaveLength(12)
    const broken = (change: (data: Json & { incidents: Json[] }) => void) => {
      const data = base()
      change(data)
      return () => readDataset(data)
    }
    expect(broken((d) => (d.record_count = 135))).toThrow('record_count 135 ≠ 12 incidents')
    expect(broken((d) => (d.incidents = []))).toThrow('incidents is not a non-empty list')
    expect(broken((d) => (d.incidents[1]!.id = d.incidents[0]!.id))).toThrow('duplicate id')
    expect(broken((d) => (d.incidents[0]!.hack_date = '2026-02-30'))).toThrow('not a date')
    expect(broken((d) => (d.incidents[0]!.hack_date = '2026-07-15'))).toThrow('outside window')
    expect(broken((d) => (d.incidents[0]!.amount_usd = 1.5))).toThrow('amount_usd')
    expect(broken((d) => (d.incidents[0]!.amount_usd = '1000'))).toThrow('amount_usd')
    expect(broken((d) => delete d.incidents[0]!.protocol)).toThrow('no protocol')
    expect(broken((d) => (d.incidents[0]!.sources = 'none'))).toThrow('sources')
    expect(broken((d) => (d.incidents[0]!.chains = 'Ethereum'))).toThrow('chains')
    expect(() => readDataset([])).toThrow('not a JSON object')
  })

  it('gives the same output for the same release, whatever order it lists incidents in', async () => {
    const mapping = { many: ['H027', 'H022', 'H148', 'H096'] }
    const first = await run(mapping, ['many'])
    const second = await run(mapping, ['many'])
    expect(second.results).toEqual(first.results)
    const reversed = await run(
      mapping,
      ['many'],
      responses(dataset((data) => data.incidents.reverse())),
    )
    expect(reversed.results).toEqual(first.results)
    expect(incidentsOf(first.results.many).map((incident) => incident.id)).toEqual([
      'H096',
      'H148',
      'H027',
      'H022',
    ])
  })

  it('maps only reviewed ids that exist in the release and list Ethereum', async () => {
    const mapping = normalizeMapping(mappingFile)
    const data = readDataset(JSON.parse(fixture('dataset.json')))
    const byId = new Map(data.incidents.map((item) => [item.id, item]))
    for (const ids of Object.values(mapping)) {
      for (const id of ids) {
        expect(byId.get(id)?.chains).toContain('Ethereum')
        expect(Object.keys(review.pending)).not.toContain(id)
      }
    }
    for (const id of Object.keys(review.pending)) expect(byId.has(id)).toBe(true)
    const { results, logs } = await run(mapping, Object.keys(mapping))
    expect(Object.values(results).every((result) => (result?.value ?? 0) > 0)).toBe(true)
    expect(
      logs.filter(
        (line) => line.includes('matches no incident') || line.includes('is not in the dataset'),
      ),
    ).toEqual([])
  })
})
