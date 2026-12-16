import {
  readStatus,
  readValue,
  statusWord,
  type Feed,
  type FeedData,
  type IndexRow,
  type Reading,
} from '@defi-dna/data'

/**
 * What a segment, dot or pill says about one feed's cell.
 *
 * `pos`, `neu`, `neg` — the feed's reading on DeFi DNA's one scale, by the rule
 * its feed.json declares. `inf` — the feed has data but its rule gives no
 * reading of this value: it gets the neutral colour, never a guess of ours.
 * `none` — no data, grey. `error` — we could not read the feed.
 */
export type Tone = 'pos' | 'neu' | 'inf' | 'neg' | 'none' | 'error'

export const TONE_LABELS: Record<Tone, string> = {
  pos: 'Positive',
  neu: 'Neutral',
  inf: 'Data available',
  neg: 'Negative',
  none: 'No data',
  error: 'Collection error',
}

/** Coverage of one feed for one protocol: covered, partial or no data. 'partial': the feed rates individual vaults of the protocol, not the protocol itself; it says nothing about the quality of the reading. */
export type Coverage = 'covered' | 'partial' | 'none' | 'error'

export const COVERAGE_LABELS: Record<Coverage, string> = {
  covered: 'Covered',
  partial: 'Partial',
  none: TONE_LABELS.none,
  error: TONE_LABELS.error,
}

export const coverageOf = (feed: Feed, data?: FeedData): Coverage => {
  if (!data || data.status === 'none') return 'none'
  if (data.status === 'error') return 'error'
  return feed.assesses === 'vault' ? 'partial' : 'covered'
}

export const coverageFromIndex = (
  row: Pick<IndexRow, 'feeds' | 'errors'>,
  feed: Feed,
): Coverage => {
  if (row.errors?.includes(feed.id)) return 'error'
  if (row.feeds[feed.id] !== true) return 'none'
  return feed.assesses === 'vault' ? 'partial' : 'covered'
}

/**
 * Order for a single feed’s column: that feed’s own positive first, then its
 * weaker readings, then absence. Never a composite across feeds.
 */
export const TONE_RANK: Record<Tone, number> = {
  pos: 0,
  neu: 1,
  inf: 2,
  neg: 3,
  error: 4,
  none: 5,
}

const FROM_READING: Record<Reading, Tone> = { positive: 'pos', neutral: 'neu', negative: 'neg' }

/** The feed's own word or band in a headline; null for a score its rule reads in bands. */
export const ruleWord = (feed: Feed, value?: string): string | null =>
  feed.status?.bands ? null : statusWord(feed.status, value)

/**
 * The headline as the feed's `status.display` words it — the figure after a
 * label — when the value matches; null leaves the value as published. Drawn
 * only: the stored value, and the rule that reads its band, are untouched.
 */
export const displayOf = (feed: Feed, value?: string): { label: string; figure: string } | null => {
  const display = feed.status?.display
  if (!display || !value) return null
  try {
    const figure = new RegExp(display.match, 'i').exec(value)?.[1]
    return figure ? { label: display.label, figure } : null
  } catch {
    return null
  }
}

export const toneOf = (feed: Feed, data?: FeedData): Tone => {
  if (!data || data.status === 'none') return 'none'
  if (data.status === 'error') return 'error'
  const reading = readStatus(feed, data)
  return reading ? FROM_READING[reading] : 'inf'
}

/** One entry of a feed's breakdown, read with its `detailStatus`; null where the rule says nothing. */
export const detailToneOf = (feed: Feed, value: string): Tone | null => {
  const reading = readValue(feed.detailStatus, value)
  return reading ? FROM_READING[reading] : null
}

/** A dashboard row: the bundle copied each feed's own reading into the index. */
export const toneFromIndex = (
  row: Pick<IndexRow, 'feeds' | 'readings' | 'errors'>,
  feedId: string,
): Tone => {
  if (row.errors?.includes(feedId)) return 'error'
  if (!row.feeds[feedId]) return 'none'
  const reading = row.readings?.[feedId]
  return reading ? FROM_READING[reading] : 'inf'
}

export type Signal = 'neg' | 'neu' | 'pos'

export const SIGNAL_LABELS: Record<Signal, string> = {
  neg: 'Negative',
  neu: 'Neutral / informational',
  pos: 'Positive',
}

/** Legends read from positive to negative. */
export const LEGEND_SIGNALS: Signal[] = ['pos', 'neu', 'neg']

/** The colour a signal group is drawn in. `neu` also holds `inf`, which shares its colour. */
export const SIGNAL_TONES: Record<Signal, Tone> = { neg: 'neg', neu: 'neu', pos: 'pos' }
