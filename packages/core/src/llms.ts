import type { Feed, Protocol, ProtocolRecord } from './types.ts'

/**
 * The texts AI assistants and crawlers read about the site: llms.txt, the
 * llms-full.txt readings and the feed lists in index.html.
 *
 * Pure functions with no file access: the pipeline and the Vite config both
 * import them, and each reads the registry its own way. Every value is copied
 * from the registry or the data as published; nothing is summarised or scored.
 */

export const SITE_URL = 'https://defidna.io'

/** The feeds and protocols the site shows, in the order it shows them. */
export interface Catalog {
  feeds: Feed[]
  protocols: Protocol[]
}

const TITLE = 'DeFi DNA Risk Intelligence by cp0x'
const SUMMARY =
  "DeFi DNA is an open-source, neutral aggregator of DeFi risk intelligence from cp0x. The dashboard shows risk feed coverage for Ethereum mainnet protocols and displays each feed's verbatim assessment, source link and date side by side without computing a composite score."

const FEEDS_MARKER = '__DEFI_DNA_FEED_NAMES__'
const FEED_LIST_MARKER = '<!-- defi-dna:feeds -->'
const PROTOCOL_LIST_MARKER = '<!-- defi-dna:protocols -->'

const oneLine = (feed: Feed): string => feed.shortFocus ?? feed.focus
const protocolUrl = (protocol: Protocol): string => `${SITE_URL}/protocol/${protocol.id}`

/** Lines joined into a text that ends with one newline and never has two blank lines in a row. */
const text = (lines: string[]): string =>
  `${lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()}\n`

/** llms.txt: what the site is, the feeds and protocols it covers, and where to read more. */
export function llmsIndex(catalog: Catalog): string {
  return text([
    `# ${TITLE}`,
    '',
    `> ${SUMMARY}`,
    '',
    '## Risk feeds',
    '',
    ...catalog.feeds.map((feed) => `- [${feed.name}](${feed.homepage}): ${oneLine(feed)}`),
    '',
    '## Protocols',
    '',
    ...catalog.protocols.map(
      (protocol) =>
        `- [${protocol.name}](${protocolUrl(protocol)})` +
        (protocol.description ? `: ${protocol.description}` : ''),
    ),
    '',
    '## Links',
    '',
    `- [App](${SITE_URL}/): the live site`,
    `- [Full readings](${SITE_URL}/llms-full.txt): every feed's current reading for every protocol, verbatim, with its date and source, refreshed with the data`,
    '- [Data repository](https://github.com/cp0x-org/defi-dna-data): published plain JSON feed records',
    '- [Source code](https://github.com/cp0x-org/defi-dna): open-source repository',
    '- [cp0x](https://cp0x.com): the community behind the site',
  ])
}

const feedSection = (feed: Feed): string[] => [
  `### ${feed.name}`,
  '',
  `- Topic: ${feed.topic}`,
  `- Assesses: ${feed.assesses}`,
  `- What it publishes: ${feed.focus}`,
  ...(feed.status ? [`- How DeFi DNA reads its scale: ${feed.status.rule}`] : []),
  ...(feed.detailStatus ? [`- How DeFi DNA reads its parts: ${feed.detailStatus.rule}`] : []),
  `- Website: ${feed.homepage}`,
  ...(feed.methodologyUrl ? [`- Methodology: ${feed.methodologyUrl}`] : []),
  '',
]

const protocolSection = (
  protocol: Protocol,
  feeds: Feed[],
  record: ProtocolRecord | undefined,
): string[] => {
  const readings: string[] = []
  const missing: string[] = []
  for (const feed of feeds) {
    const cell = record?.feeds[feed.id]
    if (cell?.status !== 'ok' || !cell.value) {
      missing.push(feed.name)
      continue
    }
    readings.push(`- ${feed.name}: ${cell.value}`)
    if (cell.updatedAt) readings.push(`  - Assessed: ${cell.updatedAt}`)
    if (cell.url) readings.push(`  - Source: ${cell.url}`)
    for (const detail of cell.details ?? []) readings.push(`  - ${detail.name}: ${detail.value}`)
  }
  return [
    `### ${protocol.name}`,
    '',
    ...(protocol.description ? [protocol.description] : []),
    `Category: ${protocol.category}`,
    `Page: ${protocolUrl(protocol)}`,
    '',
    ...readings,
    ...(missing.length > 0 ? [`- No data: ${missing.join(', ')}`] : []),
    '',
  ]
}

/** llms-full.txt: every feed's current reading for every protocol, verbatim, with date and source. */
export function llmsFull(
  input: Catalog & { records: ProtocolRecord[]; generatedAt: string },
): string {
  const records = new Map(input.records.map((record) => [record.protocolId, record]))
  return text([
    `# ${TITLE}: full readings`,
    '',
    `> ${SUMMARY} Every value below is quoted verbatim as the feed published it; DeFi DNA computes no score of its own. "No data" means the feed has nothing for that protocol, which is not a signal.`,
    '',
    `Data collected: ${input.generatedAt}`,
    `Index: ${SITE_URL}/llms.txt`,
    '',
    '## Risk feeds',
    '',
    ...input.feeds.flatMap(feedSection),
    '## Protocols',
    '',
    ...input.protocols.flatMap((protocol) =>
      protocolSection(protocol, input.feeds, records.get(protocol.id)),
    ),
  ])
}

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * index.html with its feed and protocol lists filled from the catalog. A page
 * that lost a marker is refused, so a list cannot silently go stale again.
 */
export function renderCatalogHtml(html: string, catalog: Catalog): string {
  for (const marker of [FEEDS_MARKER, FEED_LIST_MARKER, PROTOCOL_LIST_MARKER]) {
    if (!html.includes(marker)) throw new Error(`index.html lacks the marker ${marker}`)
  }
  const names = escapeHtml(catalog.feeds.map((feed) => feed.name).join(', '))
  const feeds = catalog.feeds
    .map((feed) => `<li>${escapeHtml(feed.name)}: ${escapeHtml(oneLine(feed))}</li>`)
    .join('\n')
  const protocols = catalog.protocols
    .map(
      (protocol) =>
        `<li><a href="/protocol/${escapeHtml(protocol.id)}">${escapeHtml(protocol.name)}</a></li>`,
    )
    .join('\n')
  return html
    .split(FEEDS_MARKER)
    .join(names)
    .split(FEED_LIST_MARKER)
    .join(feeds)
    .split(PROTOCOL_LIST_MARKER)
    .join(protocols)
}
