import type { Detail, FeedAdapter, FeedBlock, FeedResult } from '@defi-dna/core'

export const API = 'https://api.defisentinel.org/api/v1'
const SITE = 'https://defisentinel.org'
/** DeFi Sentinel caches protocol list and detail for 24 hours on its side; reading more often gains nothing. */
const TTL = 24 * 3600
/** The largest page `/protocols` serves. */
const PAGE = 100
/** A guard against a pagination that never ends; 296 protocols fit in three pages today. */
const MAX_PAGES = 20
/** Products carried into the table. */
const MAX_PRODUCTS = 100

export const listingUrl = (page: number) => `${API}/protocols?limit=${PAGE}&page=${page}`
export const detailUrl = (slug: string) => `${API}/protocols/${encodeURIComponent(slug)}`
const pageUrl = (slug: string) => `${SITE}/protocols/${encodeURIComponent(slug)}`

/** A row of `/protocols`; only the fields we read. */
export interface Listed {
  slug: string
  name?: string
  rating?: string
  score?: number
}

interface Listing {
  data?: Listed[]
  pagination?: { page?: number; totalPages?: number }
}

/** The fields of `/protocols/:slug` this adapter reads. */
export interface Rated extends Listed {
  auditStatus?: string
  chains?: string[]
  ratedDate?: string
  /** What the protocol page shows as “Last updated”: the latest recalculation of the score. */
  lastUpdated?: string
  riskAlertCount?: { total?: number; high?: number; medium?: number; low?: number }
  defillamaSlug?: string[]
  statusBadges?: string[]
  products?: { name?: string; strategyType?: string; riskLevel?: string }[]
}

export interface Prepared {
  listed: Map<string, Listed>
  headers: () => Promise<Record<string, string>>
}

/** The date part of an ISO timestamp, or nothing for an absent or sentinel date. */
const day = (text: string | undefined): string | undefined =>
  text && /^\d{4}-\d{2}-\d{2}/.test(text) && !text.startsWith('1970-01-01')
    ? text.slice(0, 10)
    : undefined

const hasScore = (score: unknown): score is number =>
  typeof score === 'number' && Number.isFinite(score)

/** `AAA · 97/100` — the grade and the score, as published; the scale is the methodology's. */
const headline = (rated: Rated): string | undefined => {
  const rating = rated.rating?.trim()
  const score = hasScore(rated.score) ? `${rated.score}/100` : undefined
  return [rating, score].filter(Boolean).join(' · ') || undefined
}

const breakdown = (rated: Rated): Detail[] => {
  const alerts = rated.riskAlertCount
  const details: Detail[] = []
  if (alerts && typeof alerts.total === 'number') {
    details.push({
      name: 'Active risk alerts',
      value: `${alerts.total} · high ${alerts.high ?? 0} · medium ${alerts.medium ?? 0} · low ${alerts.low ?? 0}`,
      description:
        'DeFi Sentinel’s own count of its active risk alerts for the protocol, by the severity it assigned. ' +
        'Its API publishes the counts only; the alert text is not public.',
    })
  }
  if (rated.auditStatus) details.push({ name: 'Audit status', value: rated.auditStatus })
  if (rated.statusBadges?.length)
    details.push({ name: 'Badges', value: rated.statusBadges.join(' · ') })
  const ratedOn = day(rated.ratedDate)
  if (ratedOn) details.push({ name: 'Rated', value: ratedOn })
  return details
}

const productTable = (products: NonNullable<Rated['products']>): FeedBlock => ({
  type: 'table',
  title: `Products (${products.length})`,
  note: 'Each product’s risk level as DeFi Sentinel publishes it.',
  columns: [
    { key: 'name', label: 'Product' },
    { key: 'type', label: 'Type' },
    { key: 'risk', label: 'Risk level' },
  ],
  rows: products.map((product) => ({
    name: product.name ?? null,
    type: product.strategyType ?? null,
    risk: product.riskLevel ?? null,
  })),
})

/** A protocol-wide rating can appear on more than one version's page. */
export function assess(slug: string, version: string | undefined, rated: Rated): FeedResult {
  const url = pageUrl(slug)
  const name = rated.name?.trim() || slug
  const value = headline(rated)
  if (!value) return { url, note: `DeFi Sentinel lists ${name} with no rating.` }

  const chains = rated.chains ?? []
  const onEthereum = chains.some((chain) => chain.trim().toLowerCase() === 'ethereum')
  const scope = version && version !== name ? ` The rating is not specific to ${version}.` : ''
  const networks =
    chains.length === 1
      ? ` on ${chains[0]}`
      : chains.length > 1
        ? ` across ${chains.length} chains${onEthereum ? ', including Ethereum' : ''}`
        : ''
  const missingEthereum = chains.length && !onEthereum ? ' Ethereum is not listed.' : ''
  const versions = rated.defillamaSlug ?? []
  const products = (rated.products ?? []).filter((product) => product.name)
  const updatedAt = day(rated.lastUpdated) ?? day(rated.ratedDate)

  return {
    value,
    details: breakdown(rated),
    ...(updatedAt ? { updatedAt } : {}),
    url,
    note:
      `DeFi Sentinel rates ${name}${networks}.${missingEthereum}${scope} ` +
      'Its five field scores are on the protocol page; the API does not publish them.',
    blocks: [
      {
        type: 'facts',
        items: [
          { name: 'Filed under', value: `${name} (${slug})` },
          ...(versions.length > 0
            ? [{ name: 'Covers (DefiLlama ids)', value: versions.join(', ') }]
            : []),
          ...(chains.length > 0 ? [{ name: 'Chains', value: chains.join(', ') }] : []),
          ...(updatedAt ? [{ name: 'Last updated', value: updatedAt }] : []),
        ],
      },
      ...(products.length > 0 ? [productTable(products.slice(0, MAX_PRODUCTS))] : []),
    ],
  }
}

/**
 * DeFi Sentinel — protocol ratings, AAA to C, with a score out of 100 weighted
 * across five fields (methodology at `feed.json`'s `methodologyUrl`).
 *
 * Read from the Partner API, which needs a key (DEFISENTINEL_API_KEY) sent as
 * `X-API-Key`; DeFi Sentinel gave this project a free partner key. The run
 * reads the listing in prepare() — three pages of 100 today — and one
 * `/protocols/:slug` per mapped slug in collect(), about twenty requests in
 * all, well under the documented 60 a minute. Rows of one protocol share a
 * slug and so one cached response. The key is asked for only when a request
 * misses the HTTP cache, so --offline needs none.
 */
const adapter: FeedAdapter<Prepared> = {
  id: 'defisentinel',
  secrets: ['DEFISENTINEL_API_KEY'],

  async prepare(ctx): Promise<Prepared> {
    const apiKey = process.env.DEFISENTINEL_API_KEY
    const headers = async () => {
      if (!apiKey) throw new Error('DEFISENTINEL_API_KEY is not set')
      return { 'x-api-key': apiKey }
    }

    const listed = new Map<string, Listed>()
    for (let page = 1; page <= MAX_PAGES; page++) {
      const body = await ctx.getJson<Listing>(listingUrl(page), { ttlSeconds: TTL, headers })
      if (!Array.isArray(body.data)) throw new Error('DeFi Sentinel listing has no "data" list')
      for (const row of body.data) if (row.slug) listed.set(row.slug, row)
      if (page >= (body.pagination?.totalPages ?? 1)) break
    }
    ctx.log(`${listed.size} protocols rated`)
    // A renamed slug would otherwise look like a coverage gap.
    const missing = [...new Set(Object.values(ctx.mapping).flat())].filter((s) => !listed.has(s))
    if (missing.length > 0) ctx.log(`mapped but not listed: ${missing.join(', ')}`)
    return { listed, headers }
  },

  async collect({ protocol, ctx, prepared }): Promise<FeedResult | null> {
    const [slug] = ctx.mapping[protocol.id] ?? []
    if (!slug) return null

    if (!prepared.listed.has(slug)) {
      return {
        url: pageUrl(slug),
        note: `DeFi Sentinel’s listing carries no rating for ${protocol.name} (“${slug}”) this run.`,
      }
    }
    const rated = await ctx.getJson<Rated>(detailUrl(slug), {
      ttlSeconds: TTL,
      headers: prepared.headers,
    })
    return assess(slug, protocol.group ? protocol.name : undefined, rated)
  },
}

export default adapter
