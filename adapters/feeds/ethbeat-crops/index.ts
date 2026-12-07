import type { Detail, FeedAdapter, FeedBlock, FeedResult, Finding } from '@defi-dna/core'

/**
 * Static JSON files "regenerated on every change to the reviews", served from a
 * CDN "with no API key and no rate limit" (ethbeat.org/crops/integrate). The
 * listing carries every reviewed project with its full review, so one read per
 * run covers every row; a project the listing lacks is not reviewed.
 */
const LISTING = 'https://api.ethbeat.org/v1/crops/projects.json'
const GUIDE = 'https://ethbeat.org/crops'
/** Reviews change rarely; the listing also carries `generatedAt` for anyone checking freshness. */
const TTL = 12 * 3600
/** Longest list of points we keep per property; the API publishes a handful. */
const MAX_POINTS = 100

/** The four properties, in the order ETHBEAT's guide lists them, with the question it asks of each. */
const PROPERTIES: [key: keyof Crops, label: string, asks: string][] = [
  [
    'censorshipResistance',
    'Censorship resistance',
    'Can anyone use the protocol and withdraw their funds without permission?',
  ],
  ['openSource', 'Open source', 'Can anyone inspect the code, build it, and run it independently?'],
  ['privacy', 'Privacy', 'How much privacy do users actually have?'],
  ['security', 'Security', 'Can users lose their funds?'],
]

/** One property as the API publishes it. */
export interface Property {
  /** good | warning | bad | neutral — ETHBEAT's own rating of the property. */
  sentiment: string
  /** reviewed | notReviewed | fullyTransparent (privacy only). */
  status: string
  points?: string[]
  missing?: string[]
  additionalConsiderations?: string[]
  notReviewed?: string[]
  license?: { spdxId?: string; name?: string; url?: string }
}

export interface Crops {
  censorshipResistance: Property
  openSource: Property
  privacy: Property
  security: Property
}

/** One reviewed project; only the fields this adapter reads. */
export interface Project {
  id: string
  slug: string
  name: string
  href?: string
  crops: Crops
  /** Listed in the garden: reviewed with no property rated bad. */
  inGarden?: boolean
  attestation?: {
    uid?: string
    revision?: number
    /** Unix seconds. */
    reviewedAt?: number
    explorerUrl?: string
  } | null
}

interface Listing {
  generatedAt?: number
  projects?: Project[]
}

const day = (unixSeconds: number): string => new Date(unixSeconds * 1000).toISOString().slice(0, 10)
const clean = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** `good`, or `neutral · fullyTransparent` when the status says why there is no rating. */
export const ratingOf = (property: Property): string =>
  property.status && property.status !== 'reviewed'
    ? `${property.sentiment} · ${property.status}`
    : property.sentiment

/** `Censorship resistance: good · Open source: good · Privacy: neutral · fullyTransparent · Security: good`. */
export const headlineOf = (crops: Crops): string =>
  PROPERTIES.map(([key, label]) => `${label}: ${ratingOf(crops[key])}`).join(' · ')

const detailsOf = (crops: Crops): Detail[] =>
  PROPERTIES.map(([key, label, asks]) => ({
    name: label,
    value: ratingOf(crops[key]),
    description: asks,
  }))

/** The points ETHBEAT lists under a property, each tagged with the list it came from. */
const findingsOf = (property: Property): Finding[] =>
  (
    [
      ['holds', property.points],
      ['missing', property.missing],
      ['additional consideration', property.additionalConsiderations],
      ['not reviewed', property.notReviewed],
    ] as [string, string[] | undefined][]
  )
    .flatMap(([category, items]) =>
      (items ?? []).map((text) => ({
        title: clean(text),
        severity: null,
        category,
        description: null,
      })),
    )
    .filter((finding) => finding.title)
    .slice(0, MAX_POINTS)

const factsOf = (project: Project): Detail[] => {
  const license = project.crops.openSource.license
  const attestation = project.attestation
  return (
    [
      attestation?.reviewedAt
        ? {
            name: 'Attested onchain',
            value:
              `Reviewed ${day(attestation.reviewedAt)}` +
              (attestation.revision != null ? `, revision ${attestation.revision}` : ''),
            description: attestation.explorerUrl
              ? `EAS attestation on Ethereum: ${attestation.explorerUrl}`
              : 'ETHBEAT attests every review on Ethereum through EAS.',
          }
        : null,
      project.inGarden != null
        ? {
            name: 'In the CROPS garden',
            value: project.inGarden ? 'yes' : 'no',
            description: 'ETHBEAT’s curated list of reviewed projects with no property rated bad.',
          }
        : null,
      license?.spdxId
        ? {
            name: 'License',
            value: license.spdxId,
            ...(license.name
              ? { description: license.name + (license.url ? ` — ${license.url}` : '') }
              : {}),
          }
        : null,
    ] as (Detail | null)[]
  ).flatMap((fact) => (fact ? [fact] : []))
}

const pageOf = (project: Project): string =>
  project.href ?? `https://ethbeat.org/defi/projects/${project.slug}`

/**
 * ETHBEAT CROPS — four-property reviews with an onchain attestation.
 *
 * CROPS rates a protocol on censorship resistance, open source, privacy and
 * security, each good, warning (ETHBEAT's guide says "Medium") or bad, with the
 * points that hold, what is missing and what was not reviewed. There is no
 * grade for the protocol as a whole: the headline is the four ratings verbatim,
 * `detailStatus` colours each property by ETHBEAT's own word, and nothing is
 * added up. The review date is the attestation's `reviewedAt`.
 *
 * The listing is a static file with every reviewed project; a project it
 * lacks is "not reviewed" (the per-project file answers 404, which ETHBEAT
 * asks integrators to treat "as not reviewed, not as an error").
 */
const adapter: FeedAdapter<Map<string, Project>> = {
  id: 'ethbeat-crops',

  async prepare(ctx): Promise<Map<string, Project>> {
    const body = await ctx.getJson<Listing>(LISTING, { ttlSeconds: TTL })
    if (!Array.isArray(body.projects))
      throw new Error('ETHBEAT CROPS listing has no `projects` array')
    const listed = new Map(body.projects.map((project) => [project.id, project]))
    ctx.log(`${listed.size} projects reviewed`)
    // A renamed id would otherwise look like a coverage gap.
    const missing = Object.values(ctx.mapping)
      .flat()
      .filter((id) => !listed.has(id))
    if (missing.length > 0) ctx.log(`mapped but not reviewed: ${missing.join(', ')}`)
    return listed
  },

  async collect({ protocol, ctx, prepared }): Promise<FeedResult | null> {
    const ids = ctx.mapping[protocol.id] ?? []
    if (ids.length === 0) return null

    const project = ids.flatMap((id) => prepared.get(id) ?? [])[0]
    if (!project) {
      return {
        url: GUIDE,
        note: `ETHBEAT has not reviewed ${ids.map((id) => `"${id}"`).join(', ')} under CROPS.`,
      }
    }
    for (const [key, label] of PROPERTIES) {
      if (!project.crops?.[key]?.sentiment) {
        throw new Error(`ETHBEAT CROPS ${project.id}: property "${label}" has no sentiment`)
      }
    }

    const reviewedAt = project.attestation?.reviewedAt
    const facts = factsOf(project)

    return {
      value: headlineOf(project.crops),
      details: detailsOf(project.crops),
      ...(reviewedAt ? { updatedAt: day(reviewedAt) } : {}),
      url: pageOf(project),
      note:
        `ETHBEAT files ${protocol.name} as ${project.name} ("${project.id}") in its CROPS reviews` +
        (reviewedAt ? `, attested onchain ${day(reviewedAt)}.` : '.') +
        ' Each property carries ETHBEAT’s own rating; ETHBEAT says a review “is not a certification, an audit, or an endorsement”.',
      blocks: [
        ...PROPERTIES.flatMap(([key, label]) => {
          const items = findingsOf(project.crops[key])
          return items.length > 0
            ? [
                {
                  type: 'findings' as const,
                  title: `${label}: ${ratingOf(project.crops[key])}`,
                  items,
                },
              ]
            : []
        }),
        ...(facts.length > 0 ? [{ type: 'facts' as const, items: facts }] : []),
      ] satisfies FeedBlock[],
    }
  },
}

export default adapter
