import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import { digest, manifestFor } from './release.ts'
import path from 'node:path'
import { readRecord } from './collect.ts'
import { dataPaths, loadRegistry, paths, optionalJson, type Registry } from './registry.ts'
import { readStatus } from './status.ts'
import type {
  FeedBrief,
  FeedData,
  IndexBundle,
  IndexRow,
  MetricsFile,
  ProtocolRecord,
  Reading,
  RunStatus,
} from './types.ts'

export interface BundleOptions {
  /** Where the generated files live. Default: the repository's data/. */
  dataDir?: string
  /** Where the web app reads them from. Default: apps/web/public/data. */
  webDir?: string
  registry?: Registry
}

/** Parts of a feed's breakdown the hover tip can list; the protocol page has them all. */
const BRIEF_DETAILS = 6
/** Longest excerpt of a feed's own text the hover tip quotes. */
const BRIEF_SUMMARY_CHARS = 220

/** A feed's own text cut at a word, with an ellipsis; text that fits is left as published. */
const excerpt = (text: string, limit: number): string => {
  const trimmed = text.trim()
  if (trimmed.length <= limit) return trimmed
  const cut = trimmed.slice(0, limit)
  const space = cut.lastIndexOf(' ')
  return `${(space > 0 ? cut.slice(0, space) : cut).replace(/[\s,;:.–—-]+$/, '')}…`
}

/**
 * The lines of one feed's cell the dashboard tip quotes, copied as published.
 * Nothing is derived from them; a cell with no value has nothing to quote.
 */
export const briefOf = (data: FeedData | undefined): FeedBrief | null => {
  if (data?.status !== 'ok' || !data.value) return null
  const details = (data.details ?? []).slice(0, BRIEF_DETAILS)
  const more = (data.details?.length ?? 0) - details.length
  const summary = data.summary?.trim()
  return {
    value: data.value,
    ...(details.length > 0 ? { details: details.map(({ name, value }) => ({ name, value })) } : {}),
    ...(more > 0 ? { more } : {}),
    ...(summary ? { summary: excerpt(summary, BRIEF_SUMMARY_CHARS) } : {}),
  }
}

/**
 * Merge the per-protocol files into data/index.json and copy everything the
 * frontend reads at runtime into apps/web/public/data.
 *
 * This is the only place data from different protocols meets, and all it does
 * is copy per row the TVL figure and, per feed, whether it has data, how the
 * feed itself reads its value (the rule in its feed.json) and a short quote of
 * what it published, for the hover tip. The quote is the feed's own words under
 * its own feed id; nothing is combined into a score, and nothing
 * hand-maintained is copied in — names and grouping stay in registry/protocols.json.
 */
export async function bundle(
  options: BundleOptions = {},
): Promise<{ bundle: IndexBundle; records: ProtocolRecord[] }> {
  const registry = options.registry ?? (await loadRegistry())
  const data = dataPaths(options.dataDir)
  const webDir = options.webDir ?? paths.webData
  const feeds = registry.feeds.map(({ feed }) => feed)
  const metrics: MetricsFile = (await optionalJson<MetricsFile>(data.metricsData)) ?? {}
  const status = await optionalJson<RunStatus>(data.status)
  const previous = status ? undefined : await optionalJson<IndexBundle>(data.index)
  const changes = (await optionalJson<unknown[]>(data.changelog)) ?? []
  if (!Array.isArray(changes)) throw new Error('Invalid change log')
  const changelog = JSON.stringify(changes, null, 2) + '\n'

  const records: ProtocolRecord[] = []
  const rows: IndexRow[] = []
  for (const protocol of registry.protocols) {
    const record = await readRecord(protocol.id, data.records)
    if (record && record.protocolId !== protocol.id)
      throw new Error('Mismatched protocol ' + protocol.id)
    if (record) records.push(record)
    const readings: Record<string, Reading> = {}
    const briefs: Record<string, FeedBrief> = {}
    const errors: string[] = []
    for (const feed of feeds) {
      const cell = record?.feeds[feed.id]
      if (cell?.status === 'error') errors.push(feed.id)
      const reading = readStatus(feed, cell)
      if (reading) readings[feed.id] = reading
      const brief = briefOf(cell)
      if (brief) briefs[feed.id] = brief
    }
    rows.push({
      id: protocol.id,
      tvl: metrics[protocol.id]?.['tvl']?.value ?? null,
      feeds: Object.fromEntries(feeds.map(({ id }) => [id, record?.feeds[id]?.status === 'ok'])),
      ...(errors.length > 0 ? { errors: errors.sort() } : {}),
      readings,
      briefs,
    })
  }

  const index: IndexBundle = {
    generatedAt: status?.generatedAt ?? previous?.generatedAt ?? new Date().toISOString(),
    ...((status ?? previous)?.sources ? { sources: (status ?? previous)?.sources } : {}),
    rows,
  }

  const json = `${JSON.stringify(index, null, 2)}\n`
  await fs.mkdir(path.dirname(data.index), { recursive: true })
  await fs.writeFile(data.index, json, 'utf8')

  const protocolsDir = path.join(webDir, 'protocols')
  await fs.mkdir(protocolsDir, { recursive: true })
  // Remove obsolete directory entries before installing their replacements.
  // A case-insensitive volume preserves the previous spelling on overwrite.
  const names = new Set(records.map((r) => r.protocolId + '.json'))
  for (const entry of await fs.readdir(protocolsDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.json') && !names.has(entry.name))
      await fs.unlink(path.join(protocolsDir, entry.name))
  }
  await fs.writeFile(path.join(webDir, 'index.json'), json, 'utf8')
  for (const record of records) {
    await fs.writeFile(
      path.join(protocolsDir, `${record.protocolId}.json`),
      `${JSON.stringify(record, null, 2)}\n`,
      'utf8',
    )
  }
  await fs.writeFile(
    path.join(webDir, 'metrics.json'),
    `${JSON.stringify(metrics, null, 2)}\n`,
    'utf8',
  )
  await fs.writeFile(path.join(webDir, 'changelog.json'), changelog, 'utf8')
  // Hash the exact exported bytes. Only the manifest changes location in place.
  const files: Record<string, string> = {}
  const objects = path.join(webDir, 'objects')
  await fs.mkdir(objects, { recursive: true })
  const publish = async (file: string, body: string) => {
    const hash = await digest(new TextEncoder().encode(body))
    const tmp = path.join(objects, randomUUID() + '.tmp')
    await fs.writeFile(tmp, body, 'utf8')
    await fs.rename(tmp, path.join(objects, hash + '.json'))
    files[file] = hash
  }
  await publish('index.json', json)
  await publish('metrics.json', `${JSON.stringify(metrics, null, 2)}\n`)
  await publish('changelog.json', changelog)
  if (status) await publish('status.json', `${JSON.stringify(status, null, 2)}\n`)
  for (const record of records) {
    await publish(
      'protocols/' + record.protocolId + '.json',
      `${JSON.stringify(record, null, 2)}\n`,
    )
  }
  const tmp = path.join(webDir, randomUUID() + '.tmp')
  await fs.writeFile(tmp, JSON.stringify(await manifestFor(files)) + '\n', 'utf8')
  await fs.rename(tmp, path.join(webDir, 'manifest.json'))
  return { bundle: index, records }
}
