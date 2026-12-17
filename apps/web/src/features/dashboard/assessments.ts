import type { Feed, FeedBrief } from '@defi-dna/data'
import { TONE_RANK, type Tone } from '../../shared/lib/status.ts'

/**
 * One feed on a version row, including a feed that publishes nothing.
 *
 * `none` is an empty mark: the feed has no reading, which is not the same as
 * `error`, a failed read. Order is positive, then neutral and informational,
 * then negative, then a collection error, then the empty marks — a scan order
 * inside one protocol. The protocol list is never sorted by it.
 */
export interface AssessmentItem {
  feed: Feed
  tone: Tone
  brief?: FeedBrief
}

/** A short object word for a feed that does not assess the protocol alone. */
const SCOPE_CHIP: Partial<Record<Feed['assesses'], string>> = {
  deployment: 'deployment',
  vault: 'vaults',
  'vault-protocol': 'vaults',
  pool: 'pools',
  asset: 'asset',
  research: 'research',
}

export const scopeChip = (feed: Feed): string | undefined => SCOPE_CHIP[feed.assesses]

export const assessmentItems = (
  feeds: readonly Feed[],
  tones: Record<string, Tone | undefined>,
  briefs: Record<string, FeedBrief | undefined>,
): AssessmentItem[] => {
  const shown = feeds.map((feed) => {
    const tone = tones[feed.id] ?? 'none'
    const brief = tone === 'none' ? undefined : briefs[feed.id]
    return brief ? { feed, tone, brief } : { feed, tone }
  })
  // Stable: within one reading, registry order stays. Not a ranking of feeds.
  shown.sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone])
  return shown
}
