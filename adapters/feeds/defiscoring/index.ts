import type { BarItem, Detail, FeedAdapter, FeedBlock, FeedResult } from '@defi-dna/core'

const API = 'https://defiscoring.com/api/score'
const SITE = 'https://defiscoring.com/protocols'
const DAY = 86_400
/**
 * Anonymous access is limited to 30 requests/minute per IP. Space fetches so a
 * full prepare stays under that ceiling even when the runner is otherwise busy.
 */
const GAP_MS = 2_100

interface Pillar {
  weight?: number
  value?: number
  real?: boolean
  detail?: string
  audit_count?: number
  age_days?: number | null
  tvl_usd?: number
  tvl_change_7d_pct?: number
}

interface ScoreResponse {
  success?: boolean
  protocol?: { slug?: string; name?: string; category?: string }
  score?: number
  band?: string
  pillars?: Record<string, Pillar>
  methodology?: string
  sources?: string[]
  timestamp?: string
  disclaimer?: string
}

type Prepared = Map<string, ScoreResponse | null>

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const title = (key: string): string => key.charAt(0).toUpperCase() + key.slice(1)

const pillarDescription = (pillar: Pillar): string | undefined => {
  const parts: string[] = []
  if (pillar.detail) parts.push(pillar.detail)
  if (pillar.real === false) parts.push('real: false')
  if (pillar.audit_count != null) parts.push(`audit_count: ${pillar.audit_count}`)
  if (pillar.age_days != null) parts.push(`age_days: ${pillar.age_days}`)
  if (pillar.tvl_change_7d_pct != null) parts.push(`tvl_change_7d_pct: ${pillar.tvl_change_7d_pct}`)
  return parts.length > 0 ? parts.join(' · ') : undefined
}

/**
 * The top of DeFi Scoring's own scale: its colour bands run to 100, and its
 * formula weights the pillars into a score, so a pillar sits on the same scale.
 * Used only while every published value fits under it; a value above 100 would
 * mean the scale is not what we read it as, and then the bars carry no max.
 */
const SCALE_MAX = 100

/**
 * The score and each pillar as bars on the feed's own scale. A pillar the feed
 * flags `real: false` says so beside its figure, in the feed's own field name.
 */
const scoreBars = (
  score: number,
  band: string | undefined,
  pillars: Record<string, Pillar>,
): FeedBlock | null => {
  const items: BarItem[] = [
    { label: 'Score', value: score, display: band ? `${score} · ${band}` : String(score) },
    ...Object.entries(pillars).flatMap(([key, pillar]) =>
      typeof pillar.value === 'number' && Number.isFinite(pillar.value)
        ? [
            {
              label: title(key),
              value: pillar.value,
              display:
                pillar.real === false ? `${pillar.value} · real: false` : String(pillar.value),
            },
          ]
        : [],
    ),
  ].filter((item) => item.value >= 0)
  if (items.length === 0) return null
  const fits = items.every((item) => item.value <= SCALE_MAX)
  return {
    type: 'bars',
    title: 'Score and pillars',
    scale: `${fits ? 'Out of 100: the' : 'The'} score and each pillar, as DeFi Scoring publishes them`,
    ...(fits ? { max: SCALE_MAX } : {}),
    items,
  }
}

/** Map one API payload into the fields we store for a protocol cell. */
export const assess = (slug: string, data: ScoreResponse): FeedResult => {
  const url = `${SITE}/${slug}`
  if (!data.success || typeof data.score !== 'number' || !Number.isFinite(data.score)) {
    return { url, note: `DeFi Scoring has published no score for ${slug}.` }
  }

  const band = data.band?.trim()
  const details: Detail[] = Object.entries(data.pillars ?? {}).flatMap(([key, pillar]) => {
    if (typeof pillar.value !== 'number' || !Number.isFinite(pillar.value)) return []
    const description = pillarDescription(pillar)
    return [
      {
        name: title(key),
        value: String(pillar.value),
        ...(description ? { description } : {}),
      },
    ]
  })

  const unreal = Object.entries(data.pillars ?? {})
    .filter(([, pillar]) => pillar.real === false)
    .map(([key, pillar]) => (pillar.detail ? `${title(key)} (${pillar.detail})` : title(key)))

  const notes: string[] = []
  if (unreal.length > 0) {
    notes.push(`Pillars marked real: false — ${unreal.join('; ')}.`)
  }
  if (data.sources?.length) notes.push(`Sources named by DeFi Scoring: ${data.sources.join(', ')}.`)

  const bars = scoreBars(data.score, band, data.pillars ?? {})
  const blocks: FeedBlock[] = [
    ...(bars ? [bars] : []),
    ...(data.disclaimer
      ? [{ type: 'text', title: 'Disclaimer', paragraphs: [data.disclaimer] } satisfies FeedBlock]
      : []),
  ]

  const updatedAt = data.timestamp?.slice(0, 10)
  return {
    value: band ? `${data.score} · ${band}` : String(data.score),
    ...(data.methodology ? { summary: data.methodology } : {}),
    details,
    ...(updatedAt ? { updatedAt } : {}),
    url,
    ...(notes.length > 0 ? { note: notes.join(' ') } : {}),
    ...(blocks.length > 0 ? { blocks } : {}),
  }
}

/**
 * DeFi Scoring — protocol risk score with Trust / Liveness / Security pillars.
 *
 * Scores are pulled once per run in prepare(), spaced to respect the anonymous
 * 30 req/min IP limit. collect() only reads that map, so the parallel protocol
 * pass never bursts the API. `mapping.json` names the slug DeFi Scoring files
 * each protocol under.
 */
const adapter: FeedAdapter<Prepared> = {
  id: 'defiscoring',

  async prepare(ctx): Promise<Prepared> {
    const slugs = [...new Set(Object.values(ctx.mapping).flat())]
    const scores: Prepared = new Map()

    for (let i = 0; i < slugs.length; i++) {
      if (i > 0) await wait(GAP_MS)
      const slug = slugs[i] as string
      const body = await ctx.getText(`${API}/${encodeURIComponent(slug)}`, {
        ttlSeconds: DAY,
        allowNotFound: true,
      })
      if (!body) {
        scores.set(slug, null)
        ctx.log(`${slug}: not found`)
        continue
      }
      const data = JSON.parse(body) as ScoreResponse
      if (!data.success || typeof data.score !== 'number') {
        scores.set(slug, null)
        ctx.log(`${slug}: no score`)
        continue
      }
      scores.set(slug, data)
      ctx.log(`${slug}: ${data.score}${data.band ? ` · ${data.band}` : ''}`)
    }

    return scores
  },

  async collect({ protocol, ctx, prepared: scores }): Promise<FeedResult | null> {
    const [slug] = ctx.mapping[protocol.id] ?? []
    if (!slug) return null

    const data = scores.get(slug)
    if (data === undefined) {
      return { note: `DeFi Scoring was not queried for ${slug} this run.` }
    }
    if (data === null) {
      return {
        url: `${SITE}/${slug}`,
        note: `DeFi Scoring publishes no score for ${protocol.name}.`,
      }
    }
    return assess(slug, data)
  },
}

export default adapter
