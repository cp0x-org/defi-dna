import {
  READINGS,
  type Feed,
  type FeedData,
  type Reading,
  type StatusBand,
  type StatusRule,
} from './types.ts'

/**
 * How a feed's values read on DeFi DNA's one colour scale, applied the same way
 * by the bundle (for the dashboard) and by the protocol page.
 *
 * A word or band the feed's rule lists yields its reading; a rule with `bands`
 * reads the feed's score against the cut points it states. A value the rule
 * does not match, or a feed with no rule, yields none — the page then shows the
 * value as neutral data.
 */

/** The word, band or score a rule finds in a headline, lower-case; null when it finds none. */
export function statusWord(rule: StatusRule | undefined, value: string | undefined): string | null {
  if (!rule || !value) return null
  try {
    return new RegExp(rule.match, 'i').exec(value)?.[1]?.toLowerCase() ?? null
  } catch {
    return null
  }
}

/** The last band a score reaches; null below the first band or for a score that is no number. */
const bandOf = (bands: readonly StatusBand[], score: number): Reading | null => {
  if (!Number.isFinite(score)) return null
  let reading: Reading | null = null
  for (const band of bands) {
    if (score >= band.from) reading = band.reading
  }
  return reading
}

/** The reading a rule gives one value: a word the rule lists, or the band its score reaches. */
export const readValue = (
  rule: StatusRule | undefined,
  value: string | undefined,
): Reading | null => {
  const word = statusWord(rule, value)
  if (!rule || !word) return null
  if (rule.bands) return bandOf(rule.bands, Number(word))
  const values = rule.values
  return values && Object.hasOwn(values, word) ? (values[word] ?? null) : null
}

export function readStatus(feed: Feed, data: FeedData | undefined): Reading | null {
  if (data?.status !== 'ok') return null
  return readValue(feed.status, data.value)
}

function checkBands(where: string, bands: readonly StatusBand[]): void {
  if (bands.length === 0) throw new Error(`${where}: "bands" is empty`)
  let previous = Number.NEGATIVE_INFINITY
  for (const band of bands) {
    if (typeof band.from !== 'number' || !Number.isFinite(band.from)) {
      throw new Error(`${where}: every band needs a number "from"`)
    }
    if (band.from <= previous) throw new Error(`${where}: "bands" must rise by "from"`)
    if (!READINGS.includes(band.reading)) {
      throw new Error(`${where}: a band must read as one of ${READINGS.join(', ')}`)
    }
    previous = band.from
  }
}

/** A rule that cannot be applied fails when the registry loads, not as a silent neutral later. */
export function checkStatusRule(
  id: string,
  rule: StatusRule,
  field: 'status' | 'detailStatus' = 'status',
): void {
  const where = `adapters/feeds/${id}/feed.json: "${field}"`
  if (!rule.rule?.trim()) throw new Error(`${where} needs a "rule" sentence for readers`)
  try {
    new RegExp(rule.match, 'i')
  } catch {
    throw new Error(`${where}: "match" is not a valid regular expression`)
  }
  if (rule.display) {
    if (!rule.display.label?.trim()) throw new Error(`${where}: "display" needs a "label"`)
    try {
      new RegExp(rule.display.match, 'i')
    } catch {
      throw new Error(`${where}: "display.match" is not a valid regular expression`)
    }
  }
  if ((rule.values === undefined) === (rule.bands === undefined)) {
    throw new Error(`${where} needs either "values" or "bands"`)
  }
  if (rule.bands) {
    checkBands(where, rule.bands)
    return
  }
  const entries = Object.entries(rule.values ?? {})
  if (entries.length === 0) throw new Error(`${where}: "values" is empty`)
  for (const [word, reading] of entries) {
    if (word !== word.toLowerCase()) throw new Error(`${where}: "${word}" must be lower-case`)
    if (!READINGS.includes(reading)) {
      throw new Error(`${where}: "${word}" must read as one of ${READINGS.join(', ')}`)
    }
  }
}
