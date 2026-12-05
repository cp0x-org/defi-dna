import type { MetricAdapter } from '@defi-dna/core'

const OVERVIEW =
  'https://api.llama.fi/overview/aggregators?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true&dataType=dailyVolume'

interface Entry {
  slug: string
  breakdown30d?: unknown
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isEntry(value: unknown): value is Entry {
  if (!isPlainObject(value) || typeof value.slug !== 'string') return false
  const prototype: unknown = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

/** Ethereum trading volume over 30 days, as DefiLlama publishes it in its DEX-aggregator overview, for the seed protocols that are DEX aggregators and have no Ethereum TVL. A measured quantity, not a verdict: it is shown where TVL does not apply and never combined with an assessment. The figure and its window are DefiLlama's own. An overview that cannot be read or is malformed fails the whole source, which keeps every previous value and reports the failure once; a malformed breakdown fails the read of its row. */
const adapter: MetricAdapter<Map<string, Entry>> = {
  id: 'volume',

  async prepare(ctx) {
    const answer = await ctx.getJson<{ protocols?: unknown } | null>(OVERVIEW, {
      ttlSeconds: 900,
    })
    const protocols = answer?.protocols
    if (!Array.isArray(protocols)) {
      throw new Error("DefiLlama's aggregator overview has no protocols list.")
    }
    if (protocols.length === 0) {
      throw new Error("DefiLlama's aggregator overview lists no protocols.")
    }
    const entries = new Map<string, Entry>()
    for (const entry of protocols) {
      if (!isEntry(entry)) {
        throw new Error("DefiLlama's aggregator overview has an entry without a slug.")
      }
      entries.set(entry.slug, entry)
    }
    return entries
  },

  async collect({ protocol, ctx, prepared }) {
    const slug = ctx.mapping[protocol.id]?.[0]
    if (!slug) return null

    const url = `https://defillama.com/protocol/${slug}`
    const entry = prepared.get(slug)
    if (!entry) {
      return {
        value: null,
        url,
        note: `DefiLlama lists no DEX aggregator volume for ${protocol.name}.`,
      }
    }

    const noVolume = {
      value: null,
      url,
      note: `DefiLlama publishes no 30-day Ethereum volume for ${protocol.name}.`,
    }
    const breakdown = entry.breakdown30d
    if (breakdown === undefined || breakdown === null) return noVolume
    if (!isPlainObject(breakdown)) {
      throw new Error(`DefiLlama's 30-day breakdown for ${slug} is not an object.`)
    }

    const ethereumKey = Object.keys(breakdown).find((chain) => chain.toLowerCase() === 'ethereum')
    if (ethereumKey === undefined) return noVolume
    const ethereum = breakdown[ethereumKey]
    if (!isPlainObject(ethereum)) {
      throw new Error(`DefiLlama's 30-day Ethereum breakdown for ${slug} is not an object.`)
    }

    const volumes = Object.values(ethereum)
    if (volumes.length === 0) return noVolume
    let sum = 0
    for (const value of volumes) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        throw new Error(
          `DefiLlama's 30-day Ethereum figure for ${slug} is not a non-negative number: ${JSON.stringify(value)}.`,
        )
      }
      sum += value
    }
    return {
      value: Math.round(sum),
      url,
      note: 'The 30-day Ethereum figure, as DefiLlama publishes it.',
    }
  },
}

export default adapter
