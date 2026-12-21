import type { FeedAdapter, FeedBlock, FeedResult } from '@defi-dna/core'

/**
 * The export Foreshock publishes for this project: one reading per protocol,
 * filed under our ids. Foreshock's terms for it, carried in the file itself:
 * "Show each score with its reading date and link it to its url."
 */
export const EXPORT = 'https://foreshock.tech/partners/defidna.json'
const LIBRARY = 'https://foreshock.tech/library'
/** A reading is fixed at its date and the export is regenerated as readings change; twice a day is ample. */
const TTL = 12 * 3600

/** One entry of the export; only the fields we read. */
export interface Reading {
  defidna_id?: string
  name?: string
  score?: number
  scale?: string
  band?: string
  reading_date?: string
  url?: string
}

interface Export {
  source?: string
  generated_at?: string
  terms?: string
  protocols?: Reading[]
}

/**
 * Foreshock's own id for a protocol: the library slug at the end of its url,
 * without the referral query (`?src=defidna&…`) the export adds to it.
 */
const slugOf = (url: string | undefined): string | undefined =>
  url?.startsWith(`${LIBRARY}/`)
    ? url
        .slice(LIBRARY.length + 1)
        .replace(/[?#].*$/, '')
        .replace(/\/+$/, '')
    : undefined

const isDate = (text: string | undefined): text is string =>
  !!text && /^\d{4}-\d{2}-\d{2}/.test(text) && !text.startsWith('1970-01-01')

/** Map one export entry into the fields we store for a protocol cell. */
export const assess = (slug: string, protocolName: string, reading: Reading): FeedResult => {
  const url = slugOf(reading.url) === slug ? (reading.url as string) : `${LIBRARY}/${slug}`
  const name = reading.name?.trim() || slug
  if (typeof reading.score !== 'number' || !Number.isFinite(reading.score)) {
    return { url, note: `Foreshock lists ${name} with no score.` }
  }

  const score = String(reading.score)
  const band = reading.band?.trim()
  const updatedAt = isDate(reading.reading_date) ? reading.reading_date.slice(0, 10) : undefined
  const scale = reading.scale?.trim()

  const blocks: FeedBlock[] = [
    {
      type: 'facts',
      items: [
        ...(band ? [{ name: 'Band', value: band }] : []),
        ...(scale ? [{ name: 'Scale', value: scale }] : []),
        ...(updatedAt ? [{ name: 'Reading date', value: updatedAt }] : []),
        { name: 'Filed under', value: `${name} (${slug})` },
      ],
    },
  ]

  return {
    value: band ? `${score} · ${band}` : score,
    ...(updatedAt ? { updatedAt } : {}),
    url,
    note:
      `Foreshock files ${protocolName} as “${name}” and scores the protocol as a whole, not one deployment. ` +
      'In Foreshock’s words, each reading “is fixed at the date beside it”.',
    blocks,
  }
}

/**
 * Foreshock — protocol risk score, 0 (safest) to 100 (riskiest), with a fixed
 * band (Elevated at 50 or above, Moderate below, Low-signal where too little
 * of the weight is evidenced) and the date of the reading.
 *
 * Read from the partner export Foreshock built for this project, one request
 * per run. The export files each protocol under our id (`defidna_id`) as well
 * as its own library slug; `mapping.json` names the slug, so a renamed row of
 * ours cannot silently pick up another protocol's reading. A disagreement
 * between the two is logged, not resolved.
 */
const adapter: FeedAdapter<Map<string, Reading>> = {
  id: 'foreshock',

  async prepare(ctx): Promise<Map<string, Reading>> {
    const body = await ctx.getJson<Export>(EXPORT, { ttlSeconds: TTL })
    if (!Array.isArray(body.protocols)) throw new Error('Foreshock export has no "protocols" list')

    const bySlug = new Map<string, Reading>()
    for (const reading of body.protocols) {
      const slug = slugOf(reading.url)
      if (slug) bySlug.set(slug, reading)
    }
    ctx.log(`${bySlug.size} readings in the export generated ${body.generated_at ?? '(no date)'}`)

    // Readings that match none of our slugs mean the export changed shape, not
    // that Foreshock dropped every protocol: fail, so the column keeps its values.
    const mapped = Object.values(ctx.mapping).flat()
    if (body.protocols.length > 0 && !mapped.some((slug) => bySlug.has(slug))) {
      throw new Error(
        `none of the ${body.protocols.length} readings in the Foreshock export matches mapping.json`,
      )
    }

    for (const [ours, slugs] of Object.entries(ctx.mapping)) {
      for (const slug of slugs) {
        const filed = bySlug.get(slug)?.defidna_id
        if (!bySlug.has(slug)) ctx.log(`${ours}: ${slug} is not in the export`)
        else if (filed && filed !== ours)
          ctx.log(`${ours}: the export files ${slug} under ${filed}`)
      }
    }
    return bySlug
  },

  async collect({ protocol, ctx, prepared }): Promise<FeedResult | null> {
    const [slug] = ctx.mapping[protocol.id] ?? []
    if (!slug) return null

    const reading = prepared.get(slug)
    if (!reading) {
      return {
        url: `${LIBRARY}/${slug}`,
        note: `Foreshock’s export carries no reading for ${protocol.name} (“${slug}”) this run.`,
      }
    }
    return assess(slug, protocol.name, reading)
  },
}

export default adapter
