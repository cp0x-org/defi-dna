import { createHash } from 'node:crypto'
import type { AdapterContext, ExtraIncident, MetricAdapter, MetricResult } from '@defi-dna/core'
import review from './review.json' with { type: 'json' }

const REPO = 'https://github.com/SunWeb3Sec/DeFiHackLabs'
const RAW = 'https://raw.githubusercontent.com/SunWeb3Sec/DeFiHackLabs/main'
const HOUR = 3600

/**
 * DeFiHackLabs keeps the current year in README.md and moves each finished
 * year to past/<year>/README.md (past/2021 also holds 2017–2020). The years up
 * to LAST_ARCHIVED were there when this adapter was written, so a 404 for one
 * of them is a failure. A later year may not have moved yet: its 404 is
 * accepted only while README.md still lists that year.
 */
const FIRST_ARCHIVED = 2021
const LAST_ARCHIVED = 2025

/** Longer text in these fields is exploit narrative, not a label: it is never stored. */
const MAX_LABEL = 120
const MAX_LOSS_TEXT = 80
const MAX_NAME = 80
/** Share of malformed entries in one file beyond which the format is taken to have changed. */
const MAX_MALFORMED = 0.02
/** Parsed incidents may fall this far below the count README.md states before the run fails. */
const MIN_OF_STATED = 0.95

export interface Incident {
  /** YYYYMMDD, as in the source. */
  day: string
  name: string
  classification: string
  amountUsd: number | null
  lossText?: string
  source: string
  id: string
}

/**
 * An entry as parsed. `anchor` is the path of the entry's proof-of-concept
 * file in the repository: the one thing about an entry the source does not
 * revise. It is only hashed into the id, never stored or shown.
 */
export type ParsedIncident = Omit<Incident, 'id'> & { anchor?: string }

export interface Prepared {
  incidents: Incident[]
  byKey: Map<string, Incident[]>
}

interface File {
  path: string
  year: number | null
}

/** Any line that starts an entry, well-formed or not. */
const ENTRY = /^#{1,6}\s*\d{8}\b/
const HEADER = /^### (\d{8})\s+(?:-\s+)?(.+?)(?:\s+-\s+(.*))?$/
const LOST = /^#{2,4}\s*Lost\s*:?\s*(.*)$/i
const REFERENCES = /^#{2,4}\s*Link reference/i
const URL = /https?:\/\/[^\s<>()[\]]+/g
const SOCIAL = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\//i
const STATED = /(\d[\d,]*)\s+incidents included/i
const ANCHOR = /src\/test\/[^\s)\]]+?\.sol/
const USD =
  /^~?\s*(?:\$\s*([\d,]+(?:\.\d+)?)\s*(k|m|b|thousand|million|billion)?(?:\s*usd)?|([\d,]+(?:\.\d+)?)\s*(k|m|b|thousand|million|billion)?\s*(?:usd|us\$))$/i
const SCALE: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  million: 1e6,
  b: 1e9,
  billion: 1e9,
}

/**
 * A USD figure only when the source wrote one: "$59 K", "~$2M", "120M USD".
 * Token amounts ("3,008 USDT", "~80 ETH") and bare numbers ("52000") give
 * null: pricing them would be our computation, not the source's figure.
 */
export function parseUsd(text: string): number | null {
  const match = USD.exec(text.trim())
  if (!match) return null
  const digits = match[1] ?? match[3]
  const scale = (match[2] ?? match[4])?.toLowerCase()
  const amount = Number(digits?.replace(/,/g, ''))
  if (!Number.isFinite(amount)) return null
  return Math.round(amount * (scale ? (SCALE[scale] ?? 1) : 1))
}

const validDay = (day: string): boolean => {
  if (!/^\d{8}$/.test(day)) return false
  const y = Number(day.slice(0, 4))
  const m = Number(day.slice(4, 6))
  const d = Number(day.slice(6, 8))
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

/** The first reference that opens without an account; a post on X only when nothing else is listed. */
function reference(lines: string[]): string | null {
  const start = lines.findIndex((line) => REFERENCES.test(line))
  if (start < 0) return null
  const urls: string[] = []
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('#')) break
    for (const url of line.match(URL) ?? []) urls.push(url.replace(/[.,;:]+$/, ''))
  }
  return urls.find((url) => !SOCIAL.test(url)) ?? urls[0] ?? null
}

export interface ParsedFile {
  incidents: ParsedIncident[]
  /** Entry lines that did not parse, as "line N", for the log. */
  malformed: string[]
  /** "916 incidents included" in README.md; null where the file states no total. */
  stated: number | null
}

/**
 * One README as DeFiHackLabs writes it: an entry per `### YYYYMMDD Name - Label`
 * header, up to the next entry or section. Only the date, the name, a short
 * label, the loss line and the first reference are kept. The forge commands
 * and long descriptions are never kept; the proof-of-concept path is read only
 * to be hashed into the id (assignIds).
 */
export function parseReadme(text: string, page: string): ParsedFile {
  // Lines inside ``` fences are commands and code ("# MUST use evm >= cancun"),
  // never headings: they are blanked before anything is read.
  let fenced = false
  const raw = text.split(/\r?\n/)
  const lines = raw.map((line) => {
    if (line.trimStart().startsWith('```')) {
      fenced = !fenced
      return ''
    }
    return fenced ? '' : line
  })
  const starts = lines.flatMap((line, i) => (ENTRY.test(line) ? [i] : []))
  const incidents: ParsedIncident[] = []
  const malformed: string[] = []

  starts.forEach((start, k) => {
    let end = starts[k + 1] ?? lines.length
    // The last entry stops at the next section ("## License"), not at the end of the file.
    const section = lines.slice(start + 1, end).findIndex((line) => /^#{1,2} /.test(line))
    if (section >= 0) end = start + 1 + section
    const header = HEADER.exec(lines[start] ?? '')
    const day = header?.[1] ?? ''
    const name = header?.[2]?.trim() ?? ''
    if (!validDay(day) || !name || name.length > MAX_NAME) {
      malformed.push(`line ${start + 1}`)
      return
    }
    const block = lines.slice(start + 1, end)
    const label = header?.[3]?.trim() ?? ''
    const lost = block
      .map((line) => LOST.exec(line)?.[1]?.trim())
      .find((loss) => loss !== undefined)
    // The PoC path is also in the fenced command, so the raw lines are searched.
    const anchor = raw
      .slice(start + 1, end)
      .map((line) => ANCHOR.exec(line)?.[0])
      .find(Boolean)
    incidents.push({
      day,
      name,
      classification: label.length <= MAX_LABEL ? label : '',
      amountUsd: lost ? parseUsd(lost) : null,
      ...(lost && lost.length <= MAX_LOSS_TEXT ? { lossText: lost } : {}),
      source: reference(block) ?? page,
      ...(anchor ? { anchor } : {}),
    })
  })

  const stated = STATED.exec(text)?.[1]
  return { incidents, malformed, stated: stated ? Number(stated.replace(/,/g, '')) : null }
}

/**
 * A stable id for each entry, so a record keeps it while the source revises
 * the loss, the label, the links or even the name or date.
 *
 * `defihacklabs:<12 hex>`: a hash of the entry's PoC path (915 of 916 entries
 * have one, and same-day entries of the same name have different ones). An
 * entry without a PoC path is `defihacklabs:<YYYYMMDD>:<name>`. Where two
 * entries of one file share a PoC path, the date and name are appended, and
 * `#2`, `#3`… in file order only if that still collides.
 */
export function assignIds(incidents: ParsedIncident[]): Incident[] {
  const base = (i: ParsedIncident) =>
    i.anchor
      ? `defihacklabs:${createHash('sha256').update(i.anchor).digest('hex').slice(0, 12)}`
      : `defihacklabs:${i.day}:${i.name}`
  const count = (keys: string[]) =>
    keys.reduce((seen, key) => seen.set(key, (seen.get(key) ?? 0) + 1), new Map<string, number>())

  const first = incidents.map(base)
  const firstCount = count(first)
  const second = incidents.map((i, k) =>
    (firstCount.get(first[k] as string) ?? 0) > 1 && i.anchor
      ? `${first[k]}:${i.day}:${i.name}`
      : (first[k] as string),
  )
  const secondCount = count(second)
  const used = new Map<string, number>()
  return incidents.map((parsed, k) => {
    // Everything but the anchor: the PoC path goes into the hash, nowhere else.
    const incident: Omit<Incident, 'id'> = {
      day: parsed.day,
      name: parsed.name,
      classification: parsed.classification,
      amountUsd: parsed.amountUsd,
      ...(parsed.lossText ? { lossText: parsed.lossText } : {}),
      source: parsed.source,
    }
    const key = second[k] as string
    if ((secondCount.get(key) ?? 0) === 1) return { ...incident, id: key }
    const n = (used.get(key) ?? 0) + 1
    used.set(key, n)
    return { ...incident, id: n === 1 ? key : `${key}#${n}` }
  })
}

const order = (a: Incident, b: Incident) => b.day.localeCompare(a.day) || a.id.localeCompare(b.id)

async function readFiles(ctx: AdapterContext): Promise<Incident[]> {
  const thisYear = ctx.now.getUTCFullYear()
  const archived: File[] = []
  for (let year = FIRST_ARCHIVED; year < thisYear; year++) {
    archived.push({ path: `past/${year}/README.md`, year })
  }

  const byId = new Map<string, Incident>()
  const missing: number[] = []
  /** Reads one file into byId; returns the total the file states, if any. */
  const read = async ({ path, year }: File): Promise<number | null> => {
    const optional = year !== null && year > LAST_ARCHIVED
    const text = await ctx.getText(`${RAW}/${path}`, {
      ttlSeconds: year === null ? 12 * HOUR : 7 * 24 * HOUR,
      ...(optional ? { allowNotFound: true } : {}),
    })
    if (text === '') {
      // allowNotFound turns only a 404 into an empty body; every other failure throws.
      if (optional) {
        missing.push(year)
        ctx.log(`${path}: not published yet`)
        return null
      }
      throw new Error(`${path} came back empty`)
    }
    const page = `${REPO}/blob/main/${path}`
    const parsed = parseReadme(text, page)
    const entries = parsed.incidents.length + parsed.malformed.length
    if (year === null ? parsed.stated === null && entries === 0 : parsed.incidents.length === 0) {
      throw new Error(`${path} lists no incident in the expected format`)
    }
    if (parsed.malformed.length > Math.max(1, entries * MAX_MALFORMED)) {
      throw new Error(
        `${path}: ${parsed.malformed.length} of ${entries} entries do not parse (${parsed.malformed.slice(0, 5).join(', ')})`,
      )
    }
    for (const where of parsed.malformed) ctx.log(`${path}: skipped a malformed entry at ${where}`)
    // An entry the archive and README.md both hold (a year being moved) is one
    // incident; the archive, read first, is the copy kept.
    for (const incident of assignIds(parsed.incidents)) {
      if (!byId.has(incident.id)) byId.set(incident.id, incident)
    }
    ctx.log(`${path}: ${parsed.incidents.length} incidents`)
    return parsed.stated
  }

  for (const file of archived) await read(file)
  const stated = await read({ path: 'README.md', year: null })

  const incidents = [...byId.values()].sort(order)
  const years = new Set(incidents.map((incident) => Number(incident.day.slice(0, 4))))
  for (let year = FIRST_ARCHIVED; year < thisYear; year++) {
    if (!years.has(year)) {
      throw new Error(
        missing.includes(year)
          ? `past/${year}/README.md is not published and README.md no longer lists ${year}`
          : `no incident dated ${year} in any file`,
      )
    }
  }
  if (stated !== null && incidents.length < stated * MIN_OF_STATED) {
    throw new Error(`parsed ${incidents.length} incidents; README.md states ${stated}`)
  }
  if (stated === null) ctx.log('README.md states no total; the count was not cross-checked')
  ctx.log(`${incidents.length} incidents in total`)
  return incidents
}

/** Mapping values and review entries that need a person: what matched nothing, what waits for a decision. */
function logForReview(ctx: AdapterContext, incidents: Incident[], byKey: Map<string, Incident[]>) {
  const mapped = new Set(Object.values(ctx.mapping).flat())
  for (const key of mapped) {
    if (!byKey.has(key)) ctx.log(`mapping: "${key}" matches no entry`)
  }
  const pending: Record<string, string> = review.pending
  for (const [key, why] of Object.entries(pending)) {
    ctx.log(`review: "${key}" — ${why}${byKey.has(key) ? '' : ' (no longer listed)'}`)
  }
  const seen = new Set([...mapped, ...Object.keys(pending)])
  for (const incident of incidents) {
    const lower = incident.name.toLowerCase()
    if (!review.watch.some((word) => lower.includes(word))) continue
    if (seen.has(incident.name) || seen.has(`${incident.day} ${incident.name}`)) continue
    ctx.log(`unreviewed: "${incident.day} ${incident.name}" names a tracked protocol`)
  }
}

/**
 * Incident history, as DeFiHackLabs lists it.
 *
 * DeFiHackLabs has no protocol identifiers, so mapping.json names its entries
 * exactly — a name, or a date and a name — and nothing else is attributed:
 * matching by resemblance would make the attribution ours.
 */
const adapter: MetricAdapter<Prepared> = {
  id: 'defihacklabs',

  async prepare(ctx): Promise<Prepared> {
    const incidents = await readFiles(ctx)
    const byKey = new Map<string, Incident[]>()
    for (const incident of incidents) {
      for (const key of [incident.name, `${incident.day} ${incident.name}`]) {
        byKey.set(key, [...(byKey.get(key) ?? []), incident])
      }
    }
    logForReview(ctx, incidents, byKey)
    return { incidents, byKey }
  },

  async collect({ protocol, ctx, prepared }): Promise<MetricResult | null> {
    const keys = ctx.mapping[protocol.id] ?? []
    if (keys.length === 0) return null

    const matched = new Map<string, Incident>()
    for (const key of keys) {
      for (const incident of prepared.byKey.get(key) ?? []) matched.set(incident.id, incident)
    }
    const incidents: ExtraIncident[] = [...matched.values()].sort(order).map((incident) => ({
      id: incident.id,
      date: `${incident.day.slice(0, 4)}-${incident.day.slice(4, 6)}-${incident.day.slice(6)}`,
      name: incident.name,
      amountUsd: incident.amountUsd,
      ...(incident.lossText ? { lossText: incident.lossText } : {}),
      classification: incident.classification,
      returnedFunds: null,
      source: incident.source,
    }))

    return {
      value: incidents.length,
      url: REPO,
      note: 'As DeFiHackLabs lists it, matched to this version by the entry names in mapping.json. Absence from the list is not proof that nothing happened.',
      extra: { incidents },
    }
  },
}

export default adapter
