import type { Feed, FeedBrief } from '@defi-dna/data'
import { TONE_RANK, type Tone } from '../../shared/lib/status.ts'

/**
 * One feed that has something to show on a version row.
 *
 * `none` is absent on purpose: a feed with nothing is a fact about coverage,
 * counted once, not drawn as an empty mark. `error` stays, because a failed
 * read is not the same as a gap. Order is positive, then neutral and
 * informational, then negative, then a collection error — a scan order inside
 * one protocol. The protocol list is never sorted by it.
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
): { shown: AssessmentItem[]; absent: number } => {
  const shown: AssessmentItem[] = []
  let absent = 0
  for (const feed of feeds) {
    const tone = tones[feed.id] ?? 'none'
    if (tone === 'none') {
      absent += 1
      continue
    }
    const brief = briefs[feed.id]
    shown.push(brief ? { feed, tone, brief } : { feed, tone })
  }
  // Stable: within one reading, registry order stays. Not a ranking of feeds.
  shown.sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone])
  return { shown, absent }
}

/** Coverage, not a rating: how many feeds publish nothing for this version. */
export const absentLabel = (count: number): string | null => {
  if (count <= 0) return null
  return count === 1 ? '1 feed publishes nothing' : `${count} feeds publish nothing`
}
