import type { Detail, FeedAdapter, FeedBlock, FeedResult, Finding } from '@defi-dna/core'

const API = 'https://hindenrank.com/api/v1'
const SITE = 'https://hindenrank.com/protocol'
/**
 * `limit=0` returns every protocol in one response, with the same fields the
 * per-slug endpoint serves to an anonymous caller. One read per run keeps us
 * far inside the anonymous quota of 500 requests a day.
 */
const LISTING = `${API}/protocols?limit=0`
/** Hindenrank re-scans "on a rolling schedule" and after major events; twice a day is plenty. */
const TTL = 12 * 3600
/** Longest excerpt we quote from Hindenrank's own text. */
const SUMMARY_CHARS = 700
/** The top of Hindenrank's own scale: scores run 0–100, 0 the lowest risk (see `feed.json`). */
const SCALE_MAX = 100

/**
 * The dimensions Hindenrank's methodology page names, each with the question it
 * asks and the top of the range it publishes. Two more fields come back in
 * `gradeBreakdown` without a line on that page; they are shown without a range.
 */
const DIMENSIONS: Record<string, { label: string; max?: number; asks?: string }> = {
  mechanismNovelty: {
    label: 'Mechanism novelty',
    max: 20,
    asks: 'How many of the protocol’s economic mechanisms deviate from established patterns?',
  },
  interactionSeverity: {
    label: 'Interaction severity',
    max: 25,
    asks: 'How dangerous are the interactions between mechanisms?',
  },
  oracleSurface: {
    label: 'Oracle surface area',
    max: 15,
    asks: 'How dependent is the protocol on external price data?',
  },
  documentationQuality: {
    label: 'Documentation gaps',
    max: 15,
    asks: 'How well-documented are the protocol’s mechanisms?',
  },
  trackRecord: {
    label: 'Track record',
    max: 15,
    asks: 'Has the protocol experienced exploits, bugs, or security incidents?',
  },
  scaleExposure: { label: 'Scale exposure', max: 10, asks: 'How much capital is at risk?' },
  regulatoryRisk: { label: 'Regulatory risk' },
  protocolVitality: { label: 'Protocol vitality' },
}

/** One protocol as `/protocols` lists it; only the fields this adapter reads. */
export interface Listed {
  slug: string
  name: string
  sector?: string | null
  grade: string
  rawScore: number
  gradeBreakdown?: Record<string, number>
  topRisks?: string[]
  retailRisks?: string[]
  retailSummary?: string | null
  verdict?: string | null
  /** Hindenrank's separate value grade: an investment reading, never a risk one. */
  valueGrade?: string | null
  valueRawScore?: number | null
  lastScanned?: string | null
  mechanismCount?: number
  interactionCount?: number
  criticalCount?: number
  highCount?: number
  noveltySignalCount?: number
}

interface ListingFile {
  data?: Listed[]
}

const trim = (text: string | null | undefined): string | undefined => {
  const flat = text?.replace(/\s+/g, ' ').trim()
  if (!flat) return undefined
  return flat.length > SUMMARY_CHARS ? `${flat.slice(0, SUMMARY_CHARS - 1).trimEnd()}…` : flat
}

/** `C 49/100` — the grade and the score, exactly as published, lower score = lower risk. */
export const verdictOf = (entry: Listed): string => `${entry.grade} ${entry.rawScore}/${SCALE_MAX}`

/** The breakdown Hindenrank publishes behind the score, one line per dimension, in its order. */
const breakdown = (entry: Listed): Detail[] => {
  const points = entry.gradeBreakdown ?? {}
  // The methodology's order first, then anything the API adds beyond it.
  const keys = [
    ...Object.keys(DIMENSIONS).filter((key) => key in points),
    ...Object.keys(points).filter((key) => !(key in DIMENSIONS)),
  ]
  return keys.map((key) => {
    const value = points[key]!
    const dimension = DIMENSIONS[key]
    return {
      name: dimension?.label ?? key,
      value: dimension?.max == null ? String(value) : `${value}/${dimension.max}`,
      ...(dimension?.asks
        ? { description: `${dimension.asks} Points add to the risk score.` }
        : {
            description:
              'Returned by Hindenrank’s API; its methodology page describes no range for it.',
          }),
    }
  })
}

const findings = (items: string[] | undefined): Finding[] =>
  (items ?? []).flatMap((text) => {
    const title = text.replace(/\s+/g, ' ').trim()
    return title ? [{ title, severity: null, category: null, description: null }] : []
  })

const facts = (entry: Listed): Detail[] =>
  (
    [
      entry.valueGrade
        ? {
            name: 'Value grade',
            value:
              entry.valueRawScore == null
                ? entry.valueGrade
                : `${entry.valueGrade} ${entry.valueRawScore}/${SCALE_MAX}`,
            description:
              'Hindenrank’s separate investment reading of the protocol. It is not part of the risk grade.',
          }
        : null,
      entry.sector ? { name: 'Sector', value: entry.sector } : null,
      entry.mechanismCount != null
        ? { name: 'Mechanisms analysed', value: String(entry.mechanismCount) }
        : null,
      entry.interactionCount != null
        ? {
            name: 'Interactions flagged',
            value:
              `${entry.interactionCount}` +
              (entry.criticalCount != null && entry.highCount != null
                ? ` · ${entry.criticalCount} critical, ${entry.highCount} high`
                : ''),
          }
        : null,
      entry.noveltySignalCount != null
        ? { name: 'Novelty signals', value: String(entry.noveltySignalCount) }
        : null,
    ] as (Detail | null)[]
  ).flatMap((fact) => (fact ? [fact] : []))

/**
 * What Hindenrank publishes about the slugs filed under one row. `headline` is
 * read in full; `others` are the row's other graded slugs, listed beside it with
 * their own grade and date, never combined with it.
 */
export function assess(
  protocolName: string,
  slugs: string[],
  headline: Listed,
  others: Listed[],
): FeedResult {
  const shown = [headline, ...others].map((entry) => entry.slug)
  const unlisted = slugs.filter((slug) => !shown.includes(slug))
  const summary = trim(headline.verdict)
  const about = trim(headline.retailSummary)
  const topRisks = findings(headline.topRisks)
  const retailRisks = findings(headline.retailRisks)
  const headlineFacts = facts(headline)

  return {
    value: verdictOf(headline),
    ...(summary ? { summary } : {}),
    details: breakdown(headline),
    ...(headline.lastScanned ? { updatedAt: headline.lastScanned } : {}),
    url: `${SITE}/${headline.slug}`,
    note:
      `Hindenrank files ${protocolName} as ${headline.name} ("${headline.slug}")` +
      (headline.lastScanned ? `, last scanned ${headline.lastScanned}.` : '.') +
      ' Its score runs 0–100 with 0 the lowest risk, and the grade covers the protocol on every chain it runs on, not Ethereum mainnet alone.' +
      (others.length > 0
        ? ` Also graded, shown separately: ${others.map((entry) => `${entry.name} ("${entry.slug}")`).join(', ')}.`
        : '') +
      (unlisted.length > 0 ? ` Not listed by Hindenrank: ${unlisted.join(', ')}.` : ''),
    blocks: [
      ...(others.length > 0
        ? [
            {
              type: 'facts' as const,
              title: 'Other profiles of this row',
              note: 'Each grade is Hindenrank’s own for that profile; none is combined with the headline.',
              items: others.map((entry) => ({
                name: entry.name,
                value: verdictOf(entry) + (entry.lastScanned ? ` · ${entry.lastScanned}` : ''),
                description: `${SITE}/${entry.slug}`,
              })),
            },
          ]
        : []),
      ...(topRisks.length > 0
        ? [{ type: 'findings' as const, title: 'Top risks', items: topRisks }]
        : []),
      ...(retailRisks.length > 0
        ? [{ type: 'findings' as const, title: 'Risks for depositors', items: retailRisks }]
        : []),
      ...(headlineFacts.length > 0 ? [{ type: 'facts' as const, items: headlineFacts }] : []),
      ...(about
        ? [{ type: 'text' as const, title: 'In Hindenrank’s words', paragraphs: [about] }]
        : []),
    ] satisfies FeedBlock[],
  }
}

/**
 * Hindenrank — economic design risk grades.
 *
 * Hindenrank grades protocols A to F from a 0–100 score where 0 is the lowest
 * risk, built from six published dimensions (mechanism novelty, interaction
 * severity, oracle surface, documentation, track record, scale exposure).
 * Each slug is one profile; a row that spans several (Curve's DEX and
 * LlamaLend) takes the first as its headline and lists the others beside it.
 *
 * The anonymous API tier serves the grade, breakdown, top risks, retail
 * summary and verdict with no key, 500 requests a day. One listing read per
 * run covers every protocol. Hindenrank's terms permit "linking to or citing
 * Hindenrank with attribution"; every cell links its profile page.
 */
const adapter: FeedAdapter<Map<string, Listed>> = {
  id: 'hindenrank',

  async prepare(ctx): Promise<Map<string, Listed>> {
    const body = await ctx.getJson<ListingFile>(LISTING, { ttlSeconds: TTL })
    if (!Array.isArray(body.data)) throw new Error('Hindenrank /protocols has no `data` array')
    const listed = new Map(body.data.map((entry) => [entry.slug, entry]))
    ctx.log(`${listed.size} protocols graded`)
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

    const [headline, ...others] = slugs.flatMap((slug) => prepared.get(slug) ?? [])
    if (!headline) {
      return {
        url: `${SITE}/${slugs[0]}`,
        note: `Hindenrank lists no protocol under ${slugs.map((slug) => `"${slug}"`).join(', ')}.`,
      }
    }
    return assess(protocol.name, slugs, headline, others)
  },
}

export default adapter
