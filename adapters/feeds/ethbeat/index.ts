import {
  formatUsd,
  type Detail,
  type FeedAdapter,
  type FeedBlock,
  type FeedResult,
} from '@defi-dna/core'

/**
 * The liquid staking risk comparison. The page is server-rendered with its data
 * in a `<script type="application/json" id="ssr-data">` block, the same data
 * the MIT-licensed `l2beat/l2beat` repository builds it from; ETHBEAT's public
 * API (api.ethbeat.org) does not yet serve the DeFi section. One read gives
 * every listed protocol.
 */
const PAGE = 'https://ethbeat.org/defi/liquid-staking'
const SITE = 'https://ethbeat.org'
/** ETHBEAT rebuilds the page with its data; its reviews change far less often than twice a day. */
const TTL = 12 * 3600
/** Longest excerpt we quote from ETHBEAT's own description. */
const SUMMARY_CHARS = 700
const SSR_OPEN = '<script type="application/json" id="ssr-data">'
const SSR_CLOSE = '</script>'

/** The six cells of the comparison, in the order of its columns, with the column names it prints. */
const CELLS: [key: keyof Risks, label: string][] = [
  ['minting', 'Minting'],
  ['operators', 'Node operators'],
  ['backing', 'Backing'],
  ['oracle', 'Oracle'],
  ['exit', 'Exit'],
  ['upgrades', 'Upgrades'],
]

/** One cell as ETHBEAT publishes it: a short value, a second line, its sentiment and the explanation. */
export interface RiskCell {
  value: string
  secondLine?: string
  /** good | neutral | warning — ETHBEAT's own reading of the cell. */
  sentiment: string
  description?: string
  /** A caveat ETHBEAT attaches to a cell whose main reading is better than the caveat. */
  warning?: { value: string; sentiment: string }
}

export interface Risks {
  minting: RiskCell
  operators: RiskCell
  backing: RiskCell
  oracle: RiskCell
  exit: RiskCell
  upgrades: RiskCell
}

interface Dated {
  value: number
  timestamp: number
  estimated?: boolean
}

/** One row of the liquid staking page; only the fields this adapter reads. */
export interface Entry {
  slug: string
  name: string
  href?: string
  description?: string | null
  isUnderReview?: boolean
  tokens?: { symbol: string; href?: string }[]
  /** Absent for a protocol ETHBEAT tracks but has not reviewed. */
  risks?: Risks | null
  totalValueLockedUsd?: number | null
  stakedEthShare?: Dated | null
  yield?: Dated | null
}

interface SsrData {
  props?: { entries?: Entry[] }
}

const trim = (text: string | null | undefined): string | undefined => {
  const flat = text?.replace(/\s+/g, ' ').trim()
  if (!flat) return undefined
  return flat.length > SUMMARY_CHARS ? `${flat.slice(0, SUMMARY_CHARS - 1).trimEnd()}…` : flat
}

const day = (unixSeconds: number): string => new Date(unixSeconds * 1000).toISOString().slice(0, 10)
const percent = (ratio: number): string => `${(ratio * 100).toFixed(2)}%`

/** The page's data block, parsed; throws when the page no longer carries one. */
export function entriesOf(html: string): Entry[] {
  const start = html.indexOf(SSR_OPEN)
  if (start < 0) throw new Error('ETHBEAT liquid staking page has no ssr-data block')
  const from = start + SSR_OPEN.length
  const end = html.indexOf(SSR_CLOSE, from)
  if (end < 0) throw new Error('ETHBEAT ssr-data block is not closed')
  const data = JSON.parse(html.slice(from, end)) as SsrData
  const entries = data.props?.entries
  if (!Array.isArray(entries)) throw new Error('ETHBEAT ssr-data has no `props.entries` array')
  return entries
}

/** `Minting: Permissionless · Node operators: Hybrid · … · Upgrades: Lido DAO` — the six cell values, in column order. */
export const headlineOf = (risks: Risks): string =>
  CELLS.map(([key, label]) => `${label}: ${risks[key].value}`).join(' · ')

/**
 * `5 of 9 · daily · ≤0.075% · warning` — the cell's value, its second line and
 * ETHBEAT's sentiment last, where `detailStatus` reads it. The explanation, and
 * any caveat ETHBEAT attaches, go behind the dropdown.
 */
export const cellOf = (cell: RiskCell): string =>
  [cell.value, cell.secondLine, cell.sentiment]
    .map((part) => part?.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(' · ')

const detailsOf = (risks: Risks): Detail[] =>
  CELLS.map(([key, label]) => {
    const cell = risks[key]
    const description = [
      cell.description?.replace(/\s+/g, ' ').trim(),
      cell.warning?.value
        ? `Caveat (${cell.warning.sentiment}): ${cell.warning.value.replace(/\s+/g, ' ').trim()}`
        : null,
    ]
      .filter(Boolean)
      .join(' ')
    return { name: label, value: cellOf(cell), ...(description ? { description } : {}) }
  })

/** The figures ETHBEAT prints beside the row, each with the day its data is from. */
const factsOf = (entry: Entry): Detail[] =>
  (
    [
      formatUsd(entry.totalValueLockedUsd)
        ? {
            name: 'TVL',
            value: formatUsd(entry.totalValueLockedUsd)!,
            description: 'As ETHBEAT reads it.',
          }
        : null,
      entry.stakedEthShare
        ? {
            name: 'Share of staked ETH',
            value: percent(entry.stakedEthShare.value),
            description: `As of ${day(entry.stakedEthShare.timestamp)}.`,
          }
        : null,
      entry.yield
        ? {
            name: 'Rate-implied yield',
            value: percent(entry.yield.value),
            description:
              `As of ${day(entry.yield.timestamp)}` +
              (entry.yield.estimated ? ', estimated by ETHBEAT.' : '.'),
          }
        : null,
      entry.tokens && entry.tokens.length > 0
        ? { name: 'Tokens', value: entry.tokens.map((token) => token.symbol).join(', ') }
        : null,
    ] as (Detail | null)[]
  ).flatMap((fact) => (fact ? [fact] : []))

const pageOf = (entry: Entry): string => `${SITE}${entry.href ?? `/defi/projects/${entry.slug}`}`

/**
 * ETHBEAT (ex-L2BEAT) — the liquid staking risk comparison.
 *
 * ETHBEAT reviews liquid staking protocols in six cells — minting, node
 * operators, backing, oracle, exit, upgrades — each a short reading of who can
 * do what, with its own sentiment (good, neutral, warning). It publishes no
 * grade for the protocol as a whole: the headline is the six values, verbatim,
 * and the sentiment colours each cell on the protocol page, nothing is added
 * up. A protocol the page tracks without a review is a listed row with a note.
 * ETHBEAT prints no review date with the cells; the figures beside them carry
 * their own data day.
 */
const adapter: FeedAdapter<Map<string, Entry>> = {
  id: 'ethbeat',

  async prepare(ctx): Promise<Map<string, Entry>> {
    const html = await ctx.getText(PAGE, { ttlSeconds: TTL })
    const entries = entriesOf(html)
    const listed = new Map(entries.map((entry) => [entry.slug, entry]))
    const reviewed = entries.filter((entry) => entry.risks).length
    ctx.log(`${listed.size} protocols listed, ${reviewed} reviewed`)
    // A renamed slug would otherwise look like a coverage gap.
    const missing = Object.values(ctx.mapping)
      .flat()
      .filter((slug) => !listed.has(slug))
    if (missing.length > 0) ctx.log(`mapped but not listed: ${missing.join(', ')}`)
    return listed
  },

  async collect({ protocol, ctx, prepared }): Promise<FeedResult | null> {
    const slugs = ctx.mapping[protocol.id] ?? []
    if (slugs.length === 0) return null

    const entry = slugs.flatMap((slug) => prepared.get(slug) ?? [])[0]
    if (!entry) {
      return {
        url: PAGE,
        note: `ETHBEAT lists no liquid staking protocol under ${slugs.map((slug) => `"${slug}"`).join(', ')}.`,
      }
    }
    if (!entry.risks) {
      return {
        url: pageOf(entry),
        note: `ETHBEAT lists ${entry.name} ("${entry.slug}") on its liquid staking page but has not reviewed it: no risk cells are published.`,
      }
    }
    for (const [key] of CELLS) {
      if (!entry.risks[key]?.value || !entry.risks[key]?.sentiment) {
        throw new Error(`ETHBEAT ${entry.slug}: cell "${key}" has no value or sentiment`)
      }
    }

    const summary = trim(entry.description)
    const facts = factsOf(entry)
    const several = slugs.length > 1

    return {
      value: headlineOf(entry.risks),
      ...(summary ? { summary } : {}),
      details: detailsOf(entry.risks),
      url: pageOf(entry),
      note:
        `ETHBEAT files ${protocol.name} as ${entry.name} ("${entry.slug}") on its liquid staking risk comparison` +
        (several ? ` (the first listed of ${slugs.join(', ')})` : '') +
        '. The six cells are its readings of the Ethereum mainnet protocol, each with ETHBEAT’s own sentiment; it publishes no review date with them.' +
        (entry.isUnderReview ? ' ETHBEAT marks this review as under review.' : ''),
      blocks: [
        ...(facts.length > 0 ? [{ type: 'facts' as const, items: facts }] : []),
      ] satisfies FeedBlock[],
    }
  },
}

export default adapter
