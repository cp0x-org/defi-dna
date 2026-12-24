import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import { digest, manifestFor } from './release.ts'
import path from 'node:path'
import { readSnapshot, storedNames } from './snapshot.ts'
import { asJson, installSnapshot, recordFile, obsoleteRecords } from './install.ts'
import { llmsFull } from './llms.ts'
import { dataPaths, loadRegistry, paths, type Registry } from './registry.ts'
import { readStatus } from './status.ts'
import type {
  FeedBrief,
  FeedData,
  IndexBundle,
  IndexRow,
  ProtocolRecord,
  Reading,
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
 * It also writes llms-full.txt, the same readings as plain text for AI assistants.
 */
export async function bundle(
  options: BundleOptions = {},
): Promise<{ bundle: IndexBundle; records: ProtocolRecord[] }> {
  const registry = options.registry ?? (await loadRegistry())
  const data = dataPaths(options.dataDir)
  const webDir = options.webDir ?? paths.webData
  const feeds = registry.feeds.map(({ feed }) => feed)
  const inputs = await readSnapshot(
    data.dir,
    registry.protocols.map((p) => p.id),
  )
  const { status, previous, metrics } = inputs
  const changelog = asJson(inputs.changes)
  const records: ProtocolRecord[] = []
  const rows: IndexRow[] = []
  for (const protocol of registry.protocols) {
    const record = inputs.records.get(protocol.id)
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

  const json = asJson(index)
  const protocolsDir = path.join(webDir, 'protocols')
  const prior = await storedNames(protocolsDir)
  const outputIndex = path.join(webDir, 'index.json')
  const writes = records.map((record) =>
    recordFile(protocolsDir, prior, record.protocolId, asJson(record)),
  )
  if (path.resolve(data.index) !== path.resolve(outputIndex))
    writes.push({ file: data.index, body: json })
  writes.push(
    { file: outputIndex, body: json },
    { file: path.join(webDir, 'metrics.json'), body: asJson(metrics) },
    { file: path.join(webDir, 'changelog.json'), body: changelog },
    {
      file: path.join(webDir, 'llms-full.txt'),
      body: llmsFull({
        feeds,
        protocols: registry.protocols,
        records,
        generatedAt: index.generatedAt,
      }),
    },
  )
  // Hash the exact exported bytes. Only the manifest changes location in place.
  const files: Record<string, string> = {}
  const objects = path.join(webDir, 'objects')
  await fs.mkdir(objects, { recursive: true })
  const publish = async (file: string, body: string) => {
    const hash = await digest(new TextEncoder().encode(body))
    const tmp = path.join(objects, randomUUID() + '.tmp')
    try {
      await fs.writeFile(tmp, body, 'utf8')
      await fs.rename(tmp, path.join(objects, hash + '.json'))
    } finally {
      await fs.rm(tmp, { force: true })
    }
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
  writes.push({
    file: path.join(webDir, 'manifest.json'),
    body: JSON.stringify(await manifestFor(files)) + '\n',
  })
  // Unrelated old names are retired only after the new publication is ready.
  writes.push(
    ...obsoleteRecords(
      protocolsDir,
      prior,
      records.map((r) => r.protocolId),
    ),
  )
  await installSnapshot(writes)
  return { bundle: index, records }
}
