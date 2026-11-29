import { createHash } from 'node:crypto'
import type { Detail, ExtraIncident, MetricAdapter, MetricResult } from '@defi-dna/core'
import review from './review.json' with { type: 'json' }

/**
 * Version 2 of the dataset (record 14706760). Version 1 (14047933) carries
 * duplicates and its own description points to version 2; the concept record
 * is not read, so a later version is taken only after a review.
 */
export const RECORD = 'https://zenodo.org/api/records/14706760'
export const DOI = 'https://doi.org/10.5281/zenodo.14706760'
const FILE = 'Dataset_OpenAccess_JofCyberSec_v2.csv'
const LICENCE = 'cc-by-4.0'

/**
 * What was verified by hand on 2026-11-29. The file is mostly UTF-8 with
 * stray cp1252 bytes, and the HTTP cache keeps the decoded text (U+FFFD for
 * each stray byte), so the bytes' MD5 can only be matched against the record:
 * the text is pinned by its own hash instead.
 */
export interface Release {
  /** Zenodo's checksum and size of the file, as the record states them. */
  md5: string
  size: number
  /** SHA-256 of the file as decoded UTF-8 with replacement. */
  textSha256: string
  rows: number
}
export const V2: Release = {
  md5: 'md5:324a91f4c8e23488cd6316362e7280c8',
  size: 1_315_146,
  textSha256: 'd03fd76d8ef1a6b27dcd21ac9747c106a9640421459ce22e4f11afc700f28c61',
  rows: 1141,
}

/** Zenodo files never change; a year bounds how long a withdrawn record goes unnoticed. */
const YEAR = 365 * 86_400
const MAX_LABEL = 120
const SOCIAL = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\//i
const URL_IN_TEXT = /https?:\/\/[^\s"'<>()[\]]+/g
const DATE = /^(\d{4}-\d{2}-\d{2}) \d{1,2}:\d{2}$/
const AMOUNT = /^\d+(?:\.\d+)?$/
const IMPLICATIONS = ['Target', 'Intermediary', 'Perpetrator'] as const

/**
 * The 18 columns, in order. `Aggregator Summary` is text copied from De.Fi,
 * SlowMist and ChainSec: it is checked to exist and otherwise never read.
 */
const COLUMNS = [
  'unique_key',
  'DeFi actor involved',
  'Aggregators',
  'REKT URL',
  'SlowMist URL',
  'ChainSec URL',
  'Aggregator sources URL',
  'Additional sources',
  'Aggregator Summary',
  'Event date',
  'Event year',
  'Stolen amount USD',
  'General tactic',
  'Specific tactic',
  'Strategy',
  'Implication of actor',
  'Paper category',
  'Stack category',
] as const
type Column = (typeof COLUMNS)[number]

/** One event: the authors' coding and the factual columns, nothing from the summaries. */
export interface CrimeEvent {
  key: string
  actor: string
  /** YYYY-MM-DD; null for the rows the dataset gives no date. */
  date: string | null
  amountUsd: number | null
  generalTactic: string
  specificTactic: string
  strategy: string
  implication: (typeof IMPLICATIONS)[number]
  paperCategory: string | null
  stackCategory: string | null
  aggregators: string
  /** Links only: the URL columns also hold copied tweet and headline text, which is dropped. */
  links: string[]
}

export interface Prepared {
  published: string
  window: { from: string; to: string }
  byKey: Map<string, CrimeEvent>
}

/**
 * RFC 4180: quoted fields may hold commas, doubled quotes and line breaks;
 * records end in CRLF or LF. An unterminated quote is a truncated file.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c !== '"') field += c
      else if (text[i + 1] === '"') {
        field += '"'
        i++
      } else quoted = false
    } else if (c === '"' && field === '') quoted = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (quoted) throw new Error('CSV ends inside a quoted field')
  if (field !== '' || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

const validDate = (day: string): boolean =>
  new Date(`${day}T00:00:00Z`).toISOString().startsWith(day)

/** Every http(s) link in a cell, trailing punctuation removed; the words around them are not kept. */
function linksIn(cell: string): string[] {
  const links: string[] = []
  for (const match of cell.match(URL_IN_TEXT) ?? []) {
    const url = match.replace(/[.,;:]+$/, '')
    try {
      if (!url.includes('�') && new URL(url).hostname.includes('.')) links.push(url)
    } catch {
      // Not a URL: left out.
    }
  }
  return links
}

/**
 * The file as the dataset's description defines it, or a thrown error naming
 * what is not. One bad row fails the run: the file is a fixed release, and a
 * different shape means a different file.
 */
export function readDataset(text: string, rows: number): CrimeEvent[] {
  const [header, ...records] = parseCsv(text).filter((row) => !(row.length === 1 && row[0] === ''))
  if (!header || header.join('\u0000') !== COLUMNS.join('\u0000')) {
    throw new Error(`header is not the ${COLUMNS.length} documented columns: ${header?.join(', ')}`)
  }
  const problems: string[] = []
  if (records.length !== rows) problems.push(`${records.length} rows, not ${rows}`)
  const seen = new Set<string>()
  const events: CrimeEvent[] = []
  for (const [k, record] of records.entries()) {
    const bad = (what: string) => problems.push(`row ${k + 2}: ${what}`)
    if (record.length !== COLUMNS.length) {
      bad(`${record.length} fields`)
      continue
    }
    const cell = (column: Column) => (record[COLUMNS.indexOf(column)] ?? '').trim()
    const key = cell('unique_key')
    if (!/^\d+$/.test(key)) bad(`unique_key "${key}"`)
    else if (seen.has(key)) bad(`duplicate unique_key ${key}`)
    seen.add(key)
    const actor = cell('DeFi actor involved')
    if (!actor) bad('no actor')
    const when = cell('Event date')
    const day = DATE.exec(when)?.[1] ?? null
    if (when && (!day || !validDate(day))) bad(`Event date "${when}"`)
    const amount = cell('Stolen amount USD')
    if (amount && !AMOUNT.test(amount)) bad(`Stolen amount USD "${amount}"`)
    const implication = cell('Implication of actor')
    if (!IMPLICATIONS.includes(implication as CrimeEvent['implication'])) {
      bad(`Implication of actor "${implication}"`)
    }
    for (const column of ['General tactic', 'Specific tactic', 'Strategy'] as const) {
      if (!cell(column)) bad(`no ${column}`)
    }
    events.push({
      key,
      actor,
      date: day,
      amountUsd: amount ? Number(amount) : null,
      generalTactic: cell('General tactic'),
      specificTactic: cell('Specific tactic'),
      strategy: cell('Strategy'),
      implication: implication as CrimeEvent['implication'],
      paperCategory: cell('Paper category') || null,
      stackCategory: cell('Stack category') || null,
      aggregators: cell('Aggregators'),
      links: [
        ...(cell('REKT URL') ? linksIn(cell('REKT URL')) : []),
        ...linksIn(cell('Additional sources')),
        ...linksIn(cell('Aggregator sources URL')),
      ],
    })
  }
  if (problems.length > 0) {
    throw new Error(
      `dataset does not read as documented (${problems.length}): ${problems.slice(0, 5).join('; ')}`,
    )
  }
  return events
}

/** One event as stored: the authors' coding verbatim and one link, or null when it has none. */
export function toIncident(event: CrimeEvent, date: string): ExtraIncident {
  const tactic = `${event.generalTactic} · ${event.specificTactic}`
  const details: Detail[] = [
    { name: 'Record key', value: event.key },
    { name: 'Implication of actor', value: event.implication },
    ...(event.paperCategory ? [{ name: 'Paper category', value: event.paperCategory }] : []),
    ...(event.stackCategory ? [{ name: 'Stack category', value: event.stackCategory }] : []),
    { name: 'Aggregators', value: event.aggregators },
  ]
  return {
    id: event.key,
    date,
    name: event.actor,
    amountUsd: event.amountUsd,
    classification: tactic.length <= MAX_LABEL ? tactic : event.generalTactic,
    technique: event.strategy,
    // The dataset records what was stolen, not what came back.
    returnedFunds: null,
    source: event.links.find((url) => !SOCIAL.test(url)) ?? event.links[0] ?? null,
    details,
  }
}

interface ZenodoRecord {
  metadata?: { publication_date?: string; license?: { id?: string } }
  files?: { key: string; size: number; checksum: string; links: { self: string } }[]
}

/** The adapter for one verified release; tests build it for their trimmed fixture. */
export function crimeLandscape(release: Release = V2): MetricAdapter<Prepared> {
  return {
    id: 'defi-crime-landscape',

    async prepare(ctx): Promise<Prepared> {
      const record = await ctx.getJson<ZenodoRecord>(RECORD, { ttlSeconds: YEAR })
      if (record.metadata?.license?.id !== LICENCE) {
        throw new Error(
          `Zenodo ${RECORD} states licence ${record.metadata?.license?.id}, not ${LICENCE}`,
        )
      }
      const published = record.metadata.publication_date
      if (!published || !validDate(published))
        throw new Error(`Zenodo ${RECORD} has no publication date`)
      const file = record.files?.find((candidate) => candidate.key === FILE)
      if (!file) throw new Error(`Zenodo ${RECORD} lists no ${FILE}`)
      if (file.checksum !== release.md5 || file.size !== release.size) {
        throw new Error(
          `${FILE} is now ${file.size} bytes, ${file.checksum}; verified ${release.size} bytes, ${release.md5}`,
        )
      }

      const text = await ctx.getText(file.links.self, { ttlSeconds: YEAR })
      const sha = createHash('sha256').update(text, 'utf8').digest('hex')
      if (sha !== release.textSha256) {
        throw new Error(`${FILE} as read hashes to ${sha}, not the verified ${release.textSha256}`)
      }
      const events = readDataset(text, release.rows)
      const byKey = new Map(events.map((event) => [event.key, event]))
      const days = events.flatMap((event) => (event.date ? [event.date] : [])).sort()
      const window = { from: days[0] ?? '', to: days.at(-1) ?? '' }

      ctx.log(
        `version 2, published ${published}: ${events.length} events dated ${window.from} to ` +
          `${window.to}, ${events.length - days.length} without a date`,
      )
      for (const [protocol, keys] of Object.entries(ctx.mapping)) {
        for (const key of keys) {
          if (!byKey.has(key)) ctx.log(`mapping.json: ${protocol} → ${key} matches no event`)
        }
      }
      for (const [key, reason] of Object.entries(review.pending)) {
        const event = byKey.get(key)
        ctx.log(
          event
            ? `pending review: ${key} ${event.actor} (${event.implication}): ${reason}`
            : `review.json: ${key} is not in the dataset`,
        )
      }
      return { published, window, byKey }
    },

    async collect({ protocol, ctx, prepared }): Promise<MetricResult | null> {
      const keys = ctx.mapping[protocol.id] ?? []
      if (keys.length === 0) return null

      const incidents = keys.map((key) => {
        const event = prepared.byKey.get(key)
        // Our mapping mistakes are errors, never an empty or misleading list.
        if (!event)
          throw new Error(`mapping.json maps ${key} to ${protocol.id}; the dataset has no such key`)
        // A perpetrator row is the actor's own scam: it is never another protocol's incident.
        if (event.implication === 'Perpetrator') {
          throw new Error(
            `mapping.json maps ${key} to ${protocol.id}, but the dataset codes ${event.actor} as Perpetrator`,
          )
        }
        if (!event.date)
          throw new Error(
            `mapping.json maps ${key} to ${protocol.id}; the dataset gives it no date`,
          )
        return toIncident(event, event.date)
      })
      incidents.sort((a, b) => b.date.localeCompare(a.date) || Number(a.id) - Number(b.id))

      const { published, window } = prepared
      const intermediary = incidents.some((incident) =>
        incident.details?.some((detail) => detail.value === 'Intermediary'),
      )
      return {
        value: incidents.length,
        updatedAt: published,
        url: DOI,
        note:
          'A static historical dataset, not a live feed: version 2 of “Mapping the DeFi Crime ' +
          `Landscape”, published ${published}, lists events dated ${window.from} to ${window.to} and ` +
          'nothing later. Events are matched to this version by record key. Amounts are the ' +
          'dataset’s; absence from it is not proof that nothing happened.' +
          (intermediary
            ? ' Rows coded Intermediary are events in which users were deceived through the ' +
              'protocol’s own name or front end, not an exploit of its contracts.'
            : ''),
        extra: { incidents },
      }
    },
  }
}

export default crimeLandscape()
