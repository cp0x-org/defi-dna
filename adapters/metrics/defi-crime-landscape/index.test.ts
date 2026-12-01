import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fakeContext } from '@defi-dna/core/testing'
import { normalizeMapping, type Mapping, type MetricResult, type Protocol } from '@defi-dna/core'
import { describe, expect, it } from 'vitest'
import mappingFile from './mapping.json' with { type: 'json' }
import review from './review.json' with { type: 'json' }
import adapter, {
  RECORD,
  V2,
  crimeLandscape,
  parseCsv,
  readDataset,
  type Release,
} from './index.ts'

/*
 * Fixtures are trimmed from the real responses (fetched 2026-11-29): the
 * Zenodo record of version 2, and 15 of the 1,141 rows with their columns
 * unchanged except two. `Aggregator Summary` reads REDACTED in every row (and
 * spans two lines, with a quote, in the first): no test may ever see it
 * again in the output. `Aggregator sources URL` keeps only its links; where
 * the real cell also held copied tweet or headline text, that is REDACTED.
 */
const RAW = readFileSync(new URL('./fixtures/dataset.csv', import.meta.url))
const FILE = `${RECORD}/files/Dataset_OpenAccess_JofCyberSec_v2.csv/content`
const record = () =>
  JSON.parse(readFileSync(new URL('./fixtures/record.json', import.meta.url), 'utf8'))
/** As the HTTP cache stores it: UTF-8 decoded with replacement. */
const decode = (bytes: Buffer) => new TextDecoder('utf-8').decode(bytes)
const TEXT = decode(RAW)

/** The release pins for a given text: Zenodo's real record values, the text's own hash and row count. */
const pinsFor = (text: string, rows = 15): Release => ({
  ...V2,
  textSha256: createHash('sha256').update(text, 'utf8').digest('hex'),
  rows,
})

const protocol = (id: string): Protocol => ({ id, name: id, category: 'test' })

async function run(
  mapping: Mapping,
  ids: string[],
  text: string = TEXT,
  serve: Record<string, unknown> = { [RECORD]: record(), [FILE]: text },
) {
  const metric = crimeLandscape(pinsFor(text))
  const ctx = fakeContext(serve, { mapping })
  const logs: string[] = []
  ctx.log = (line: string) => logs.push(line)
  const prepared = await metric.prepare!(ctx)
  const results: Record<string, MetricResult | null> = {}
  for (const id of ids)
    results[id] = await metric.collect({ protocol: protocol(id), ctx, prepared })
  return { results, logs, requests: ctx.requests, prepared, metric, ctx }
}
const incidentsOf = (result: MetricResult | null | undefined) => result?.extra?.incidents ?? []

describe('DeFi Crime Landscape dataset', () => {
  it('reads version 2 by its record, keeps the record keys and the authors’ coding', async () => {
    const { results, requests, logs } = await run({ 'compound-v2': ['398', '260'] }, [
      'compound-v2',
    ])
    expect(requests).toEqual([RECORD, FILE])
    expect(logs[0]).toBe(
      'version 2, published 2025-01-20: 15 events dated 2018-12-28 to 2022-08-09, 1 without a date',
    )
    const result = results['compound-v2']
    expect(result?.value).toBe(2)
    expect(result?.updatedAt).toBe('2025-01-20')
    expect(result?.url).toBe('https://doi.org/10.5281/zenodo.14706760')
    expect(result?.note).toContain('not a live feed')
    expect(result?.note).toContain('dated 2018-12-28 to 2022-08-09 and nothing later')
    expect(result?.note).not.toContain('Intermediary')
    expect(incidentsOf(result)).toEqual([
      {
        id: '260',
        date: '2021-10-04',
        name: 'Compound Finance',
        amountUsd: 68_800_000,
        classification: 'Contract vulnerability · Access control flaw',
        technique: 'Technical vulnerability',
        returnedFunds: null,
        source: 'https://de.fi/rekt-database/compound_finance',
        details: [
          { name: 'Record key', value: '260' },
          { name: 'Implication of actor', value: 'Target' },
          { name: 'Paper category', value: 'Lending' },
          { name: 'Stack category', value: 'P' },
          { name: 'Aggregators', value: 'REKT and SlowMist' },
        ],
      },
      expect.objectContaining({ id: '398', date: '2021-09-29', amountUsd: 80_000_000 }),
    ])
  })

  it('never stores the aggregators’ summaries or copied text', async () => {
    const { results, prepared } = await run(
      { a: ['398', '260', '416', '382'], b: ['253', '661', '138'] },
      ['a', 'b'],
    )
    expect(JSON.stringify(results)).not.toContain('REDACTED')
    expect(JSON.stringify([...prepared.byKey.values()])).not.toContain('REDACTED')
  })

  it('reads quoted fields, embedded line breaks and padded names', () => {
    const rows = parseCsv('a,b\r\n"x, ""y""\r\nz",2\r\n')
    expect(rows).toEqual([
      ['a', 'b'],
      ['x, "y"\r\nz', '2'],
    ])
    const events = readDataset(TEXT, 15)
    expect(events.map((event) => event.key)).toContain('398')
    expect(events.find((event) => event.key === '253')?.actor).toBe(
      'Alpha Finance (Alpha Homora V2)',
    )
  })

  it('keeps missing values null and refuses to show an undated event', async () => {
    const { results, prepared, metric, ctx } = await run({ lucky: ['661'] }, ['lucky'])
    expect(incidentsOf(results.lucky)[0]).toMatchObject({ id: '661', amountUsd: null })
    const undated = prepared.byKey.get('572')
    expect(undated?.date).toBeNull()
    expect(undated?.amountUsd).toBeNull()
    expect(prepared.byKey.get('16')?.stackCategory).toBeNull()
    ctx.mapping = { eos: ['572'] }
    await expect(metric.collect({ protocol: protocol('eos'), ctx, prepared })).rejects.toThrow(
      'gives it no date',
    )
  })

  it('links the REKT page first, then any link that is not a post on X, else null', async () => {
    const { results } = await run({ a: ['398'], b: ['138'], c: ['253'] }, ['a', 'b', 'c'])
    expect(incidentsOf(results.a)[0]?.source).toBe('https://de.fi/rekt-database/compound_finance')
    expect(incidentsOf(results.b)[0]?.source).toBe(
      'https://en.cryptonomist.ch/2022/03/25/hacker-attack-veve-gems-stolen/',
    )
    expect(incidentsOf(results.c)[0]?.source).toBeNull()
  })

  it('reads stray cp1252 bytes as replacement characters and keeps no link they touch', async () => {
    const text = decode(
      Buffer.from(
        RAW.toString('latin1').replace(
          '(1) https://www.jinse.com/lives/73410.htm.',
          'we\x92re (1) https://www.jin\x92se.com/x (2) https://www.jinse.com/lives/73410.htm.',
        ),
        'latin1',
      ),
    )
    expect(text).toContain('we�re')
    const { results } = await run({ lucky: ['661'] }, ['lucky'], text)
    expect(incidentsOf(results.lucky)[0]?.source).toBe('https://www.jinse.com/lives/73410.htm')
  })

  it('maps Target and Intermediary events, says what Intermediary means, and refuses Perpetrator', async () => {
    const target = await run({ 'compound-v2': ['398'] }, ['compound-v2'])
    expect(target.results['compound-v2']?.note).not.toContain('Intermediary')
    const { results } = await run({ curve: ['16'] }, ['curve'])
    expect(incidentsOf(results.curve)[0]?.details).toContainEqual({
      name: 'Implication of actor',
      value: 'Intermediary',
    })
    expect(results.curve?.note).toContain(
      'Rows coded Intermediary are events in which users were deceived through the protocol’s own name or front end',
    )
    const perpetrator = await run({ yearn: ['1050'] }, [])
    await expect(
      perpetrator.metric.collect({
        protocol: protocol('yearn'),
        ctx: perpetrator.ctx,
        prepared: perpetrator.prepared,
      }),
    ).rejects.toThrow('codes Yearn as Perpetrator')
  })

  it('gives null to an unmapped protocol and an error to a key that names nothing', async () => {
    const { results } = await run({ 'compound-v2': ['398'] }, ['uniswap-v4'])
    expect(results['uniswap-v4']).toBeNull()
    const missing = await run({ curve: ['99999'] }, [])
    expect(missing.logs).toContain('mapping.json: curve → 99999 matches no event')
    await expect(
      missing.metric.collect({
        protocol: protocol('curve'),
        ctx: missing.ctx,
        prepared: missing.prepared,
      }),
    ).rejects.toThrow('the dataset has no such key')
  })

  it('refuses another file, another licence, a changed or truncated download, and a failed read', async () => {
    const prepare = (serve: Record<string, unknown>, text = TEXT) =>
      crimeLandscape(pinsFor(text)).prepare!(fakeContext(serve))
    const ok = () => ({ [RECORD]: record(), [FILE]: TEXT })
    await expect(prepare({ ...ok(), [FILE]: TEXT.slice(0, 4000) })).rejects.toThrow(
      'not the verified',
    )
    await expect(
      prepare({ ...ok(), [FILE]: TEXT.replace('80000000', '80000001') }),
    ).rejects.toThrow('not the verified')
    const changed = record()
    changed.files[0].checksum = 'md5:00000000000000000000000000000000'
    await expect(prepare({ ...ok(), [RECORD]: changed })).rejects.toThrow('verified 1315146 bytes')
    const relicensed = record()
    relicensed.metadata.license = { id: 'cc-by-nc-4.0' }
    await expect(prepare({ ...ok(), [RECORD]: relicensed })).rejects.toThrow('not cc-by-4.0')
    const v1 = record()
    v1.files[0].key = 'Dataset_OpenAccess_JofCyberSec.csv'
    await expect(prepare({ ...ok(), [RECORD]: v1 })).rejects.toThrow(
      'lists no Dataset_OpenAccess_JofCyberSec_v2.csv',
    )
    await expect(prepare({ [RECORD]: null })).rejects.toThrow('404')
    await expect(prepare({ ...ok(), [FILE]: null })).rejects.toThrow('404')
    // The real release pins refuse the trimmed fixture outright.
    await expect(adapter.prepare!(fakeContext(ok()))).rejects.toThrow('not the verified')
  })

  it('validates every row against the documented columns', () => {
    const lines = TEXT.split('\r\n')
    const edit = (row: string, from: string, to: string) =>
      lines.map((line) => (line.startsWith(`${row},`) ? line.replace(from, to) : line)).join('\r\n')
    expect(() => readDataset(TEXT, 1141)).toThrow('15 rows, not 1141')
    expect(() => readDataset(TEXT.replace('unique_key', 'key'), 15)).toThrow('header')
    expect(() => readDataset(edit('469', '2020-06-28 0:00', '2020-06-31 0:00'), 15)).toThrow(
      'Event date',
    )
    expect(() => readDataset(edit('469', ',523613,', ',523k,'), 15)).toThrow('Stolen amount USD')
    expect(() => readDataset(edit('469', ',Target,', ',Victim,'), 15)).toThrow(
      'Implication of actor',
    )
    expect(() => readDataset(edit('469', '469,', '398,'), 15)).toThrow('duplicate unique_key 398')
    expect(() => readDataset(edit('469', ',Balancer,', ',Balancer,extra,'), 15)).toThrow(
      '19 fields',
    )
    expect(() => readDataset(`${TEXT}"unterminated`, 15)).toThrow('inside a quoted field')
  })

  it('gives the same output for the same file, whatever the row order', async () => {
    const mapping = { 'compound-v2': ['398', '260'], other: ['661', '138'] }
    const first = await run(mapping, Object.keys(mapping))
    const second = await run(mapping, Object.keys(mapping))
    expect(second.results).toEqual(first.results)
    const [header, ...rest] = TEXT.trimEnd().split(/\r\n(?=\d+,)/)
    const reordered = [header, ...rest.reverse()].join('\r\n') + '\r\n'
    expect((await run(mapping, Object.keys(mapping), reordered)).results).toEqual(first.results)
  })

  it('maps only reviewed, dated, non-Perpetrator events and reviews every candidate it names', async () => {
    const mapping = normalizeMapping(mappingFile)
    const byKey = new Map(readDataset(TEXT, 15).map((event) => [event.key, event]))
    for (const keys of Object.values(mapping)) {
      for (const key of keys) {
        expect(byKey.get(key)?.implication).not.toBe('Perpetrator')
        expect(byKey.get(key)?.date).not.toBeNull()
        expect(Object.keys(review.pending)).not.toContain(key)
      }
    }
    for (const key of Object.keys(review.pending)) expect(byKey.has(key)).toBe(true)
    const { results, logs } = await run(mapping, Object.keys(mapping))
    expect(Object.values(results).every((result) => (result?.value ?? 0) > 0)).toBe(true)
    expect(
      logs.filter(
        (line) => line.includes('matches no event') || line.includes('is not in the dataset'),
      ),
    ).toEqual([])
  })
})
