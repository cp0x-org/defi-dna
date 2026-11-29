import { createHash } from 'node:crypto'
import type { Detail, ExtraIncident, MetricAdapter, MetricResult } from '@defi-dna/core'
import review from './review.json' with { type: 'json' }

/**
 * The version record of v1.0, not the concept record (21906486), which
 * resolves to whatever version is newest. A newer version is read only after
 * its licence and provenance are approved: change these four constants then.
 * ack3.ai also serves a v2.0 (https://ack3.ai/research/defi-hacks-h1-2026/dataset.json)
 * whose package carries no licence file; it is not read until ack3 confirms
 * that the page's "CC BY 4.0" covers those files.
 */
export const RECORD = 'https://zenodo.org/api/records/21906487'
export const DOI = 'https://doi.org/10.5281/zenodo.21906487'
const VERSION = '1.0'
const FILE = 'ack3-h1-2026-defi-incidents-v1.0.json'
const LICENCE = 'cc-by-4.0'

/** A published Zenodo version never changes; a week only bounds how long a withdrawn record goes unnoticed. */
const WEEK = 7 * 86_400
/** Longer attack descriptions read as exploit mechanics, not a label: they are never stored. */
const MAX_LABEL = 120
const ETHEREUM = 'Ethereum'
const SOCIAL = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\//i
const DATE = /^\d{4}-\d{2}-\d{2}$/

interface ZenodoFile {
  key: string
  size: number
  /** "md5:<hex>", as Zenodo states it. */
  checksum: string
  links: { self: string }
}

interface ZenodoRecord {
  metadata?: { version?: string; publication_date?: string; license?: { id?: string } }
  files?: ZenodoFile[]
}

/** One incident as the dataset publishes it (codebook.md). Audit fields are read but not stored. */
interface SourceIncident {
  id: string
  protocol: string
  hack_date: string
  amount_usd: number | null
  chains: string[]
  attack_type: string
  verification: string
  independent_source_count: number
  sources: { publisher?: string; kind?: string; url: string }[]
}

export interface Dataset {
  version: string
  generated: string
  window: { from: string; to: string }
  incidents: SourceIncident[]
}

export interface Prepared {
  version: string
  /** When Zenodo published this version: the source's date, not ours. */
  published: string
  generated: string
  window: { from: string; to: string }
  byId: Map<string, SourceIncident>
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''
const isDate = (value: unknown): value is string =>
  typeof value === 'string' &&
  DATE.test(value) &&
  new Date(`${value}T00:00:00Z`).toISOString().startsWith(value)

/**
 * The dataset as codebook.md describes it, or a thrown error naming what is
 * not. Any problem fails the whole run: a frozen release that does not read
 * as documented is not the release that was reviewed.
 */
export function readDataset(data: unknown): Dataset {
  const problems: string[] = []
  if (!isObject(data)) throw new Error('ack3 dataset is not a JSON object')
  if (data.version !== VERSION) problems.push(`version is ${String(data.version)}, not ${VERSION}`)
  if (!isDate(data.generated)) problems.push('generated is not a date')
  const window = isObject(data.window) ? data.window : {}
  if (!isDate(window.from) || !isDate(window.to)) problems.push('window is not two dates')
  const incidents = Array.isArray(data.incidents) ? (data.incidents as unknown[]) : null
  if (!incidents || incidents.length === 0) problems.push('incidents is not a non-empty list')
  else if (data.record_count !== incidents.length) {
    problems.push(`record_count ${String(data.record_count)} ≠ ${incidents.length} incidents`)
  }

  const seen = new Set<string>()
  for (const [k, item] of (incidents ?? []).entries()) {
    const at = isObject(item) && isText(item.id) ? item.id : `#${k}`
    const bad = (what: string) => problems.push(`${at}: ${what}`)
    if (!isObject(item)) {
      bad('not an object')
      continue
    }
    if (!isText(item.id)) bad('no id')
    else if (seen.has(item.id)) bad('duplicate id')
    else seen.add(item.id)
    if (!isText(item.protocol)) bad('no protocol')
    if (!isDate(item.hack_date)) bad('hack_date is not a date')
    else if (isDate(window.from) && isDate(window.to)) {
      if (item.hack_date < window.from || item.hack_date > window.to)
        bad('hack_date outside window')
    }
    const amount = item.amount_usd
    if (amount !== null && !(Number.isInteger(amount) && (amount as number) >= 0)) {
      bad('amount_usd is neither null nor a whole number')
    }
    if (!Array.isArray(item.chains) || !item.chains.every(isText)) bad('chains is not a list')
    if (typeof item.attack_type !== 'string') bad('no attack_type')
    if (!isText(item.verification)) bad('no verification')
    if (!Number.isInteger(item.independent_source_count)) bad('no independent_source_count')
    if (
      !Array.isArray(item.sources) ||
      !item.sources.every((source) => isObject(source) && isText(source.url))
    ) {
      bad('sources is not a list of links')
    }
  }
  if (problems.length > 0) {
    const shown = problems.slice(0, 5).join('; ')
    throw new Error(`ack3 dataset does not read as documented (${problems.length}): ${shown}`)
  }
  return data as unknown as Dataset
}

/** The protocol's own report first, then any link that opens without an account; a post on X only as a last resort. */
function pickSource(sources: SourceIncident['sources']): string | null {
  const open = sources.filter((source) => !SOCIAL.test(source.url))
  return (
    open.find((source) => source.kind === 'protocol')?.url ??
    open[0]?.url ??
    sources[0]?.url ??
    null
  )
}

/** One incident as stored: the source's fields, verbatim, minus the audit history and long descriptions. */
export function toIncident(item: SourceIncident): ExtraIncident {
  const details: Detail[] = [
    { name: 'ack3 id', value: item.id },
    ...(item.chains.length > 0 ? [{ name: 'Chains', value: item.chains.join(', ') }] : []),
    { name: 'Verification', value: item.verification },
    { name: 'Independent sources', value: String(item.independent_source_count) },
  ]
  const attack = item.attack_type.trim()
  return {
    id: item.id,
    date: item.hack_date,
    name: item.protocol.trim(),
    amountUsd: item.amount_usd,
    classification: attack.length <= MAX_LABEL ? attack : '',
    // The dataset does not model recoveries (known-issues.md): none is stored.
    returnedFunds: null,
    source: pickSource(item.sources),
    details,
  }
}

const adapter: MetricAdapter<Prepared> = {
  id: 'ack3',

  async prepare(ctx): Promise<Prepared> {
    const record = await ctx.getJson<ZenodoRecord>(RECORD, { ttlSeconds: WEEK })
    const meta = record.metadata ?? {}
    if (meta.version !== VERSION) {
      throw new Error(`Zenodo ${RECORD} is version ${meta.version}; only ${VERSION} is approved`)
    }
    if (meta.license?.id !== LICENCE) {
      throw new Error(`Zenodo ${RECORD} states licence ${meta.license?.id}, not ${LICENCE}`)
    }
    if (!isDate(meta.publication_date)) throw new Error(`Zenodo ${RECORD} has no publication date`)
    const file = record.files?.find((candidate) => candidate.key === FILE)
    if (!file) throw new Error(`Zenodo ${RECORD} lists no ${FILE}`)

    // A short or altered download must not pass for the release: Zenodo's own size and checksum decide.
    const text = await ctx.getText(file.links.self, { ttlSeconds: WEEK })
    const size = Buffer.byteLength(text, 'utf8')
    const md5 = `md5:${createHash('md5').update(text, 'utf8').digest('hex')}`
    if (size !== file.size || md5 !== file.checksum) {
      throw new Error(
        `${FILE}: ${size} bytes, ${md5}; Zenodo states ${file.size} bytes, ${file.checksum}`,
      )
    }
    const dataset = readDataset(JSON.parse(text))
    const byId = new Map(dataset.incidents.map((item) => [item.id, item]))

    ctx.log(
      `version ${dataset.version}, published ${meta.publication_date}, generated ${dataset.generated}: ` +
        `${byId.size} incidents dated ${dataset.window.from} to ${dataset.window.to}`,
    )
    for (const [protocol, ids] of Object.entries(ctx.mapping)) {
      for (const id of ids) {
        if (!byId.has(id)) ctx.log(`mapping.json: ${protocol} → ${id} matches no incident`)
      }
    }
    for (const [id, reason] of Object.entries(review.pending)) {
      const item = byId.get(id)
      ctx.log(
        item
          ? `pending review: ${id} ${item.protocol}: ${reason}`
          : `review.json: ${id} is not in the dataset`,
      )
    }

    return {
      version: dataset.version,
      published: meta.publication_date,
      generated: dataset.generated,
      window: dataset.window,
      byId,
    }
  },

  async collect({ protocol, ctx, prepared }): Promise<MetricResult | null> {
    const ids = ctx.mapping[protocol.id] ?? []
    if (ids.length === 0) return null

    const incidents = ids.map((id) => {
      const item = prepared.byId.get(id)
      // A mapping that names nothing, or another chain, is our mistake: an error, not an empty list.
      if (!item)
        throw new Error(`mapping.json maps ${id} to ${protocol.id}; the dataset has no such id`)
      if (!item.chains.includes(ETHEREUM)) {
        throw new Error(
          `mapping.json maps ${id} to ${protocol.id}, but ack3 lists it on ${item.chains.join(', ') || 'no chain'}, not Ethereum`,
        )
      }
      return toIncident(item)
    })
    incidents.sort((a, b) => b.date.localeCompare(a.date) || (a.id ?? '').localeCompare(b.id ?? ''))

    const { version, published, window } = prepared
    return {
      value: incidents.length,
      updatedAt: published,
      url: DOI,
      note:
        `A versioned historical dataset, not a live feed: ack3 version ${version}, published ` +
        `${published}, lists incidents dated ${window.from} to ${window.to}. Matched to this ` +
        'version by ack3 incident id. Losses are ack3’s estimates; absence from the dataset is ' +
        'not proof that nothing happened.',
      extra: { incidents },
    }
  },
}

export default adapter
