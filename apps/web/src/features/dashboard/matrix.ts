import { feedName, feeds } from '../../shared/lib/registry.ts'
import { TONE_RANK } from '../../shared/lib/status.ts'
import { dataCount, groupRows, groupTone, type Group, type Row } from './rows.ts'
import { categoryLabel } from '../../shared/lib/view.ts'

/**
 * The orders a visitor can pick. The default is TVL, a measured quantity —
 * never a composite risk ranking. A feed column sorts by that feed’s own
 * reading only; incident counts are facts too. Each column has a primary
 * direction and a reverse on the second click of its header.
 */
const BASE_SORTS = {
  'tvl-desc': 'TVL · high to low',
  'tvl-asc': 'TVL · low to high',
  'name-asc': 'Name · A–Z',
  'name-desc': 'Name · Z–A',
  'incidents-desc': 'Incidents · most first',
  'incidents-asc': 'Incidents · least first',
} as const

export type BaseSortKey = keyof typeof BASE_SORTS
export type FeedSortDir = 'desc' | 'asc'
export type FeedSortKey = `feed-${FeedSortDir}:${string}`
export type SortKey = BaseSortKey | FeedSortKey

/** Primary feed sort is positive first (`desc`); the reverse is no-data first. */
export const feedSortKey = (feedId: string, dir: FeedSortDir = 'desc'): FeedSortKey =>
  `feed-${dir}:${feedId}`

export const isFeedSort = (sort: SortKey): sort is FeedSortKey =>
  sort.startsWith('feed-desc:') || sort.startsWith('feed-asc:')

export const feedIdOfSort = (sort: FeedSortKey): string => sort.slice(sort.indexOf(':') + 1)

export const feedSortDir = (sort: FeedSortKey): FeedSortDir =>
  sort.startsWith('feed-asc:') ? 'asc' : 'desc'

export const SORTS: Record<SortKey, string> = {
  ...BASE_SORTS,
  ...Object.fromEntries(
    feeds.flatMap((feed) => [
      [feedSortKey(feed.id, 'desc'), `${feed.name} · positive first`],
      [feedSortKey(feed.id, 'asc'), `${feed.name} · no data first`],
    ]),
  ),
}

export const TVL_MIN = {
  '10m': { label: '> $10M', min: 1e7 },
  '100m': { label: '> $100M', min: 1e8 },
  '1b': { label: '> $1B', min: 1e9 },
} as const satisfies Record<string, { label: string; min: number }>
export type TvlBand = keyof typeof TVL_MIN

/** A table's keys in declaration order, typed as the keys they are. */
export const keysOf = <T extends object>(table: T): Extract<keyof T, string>[] =>
  Object.keys(table) as Extract<keyof T, string>[]

/** What the dashboard is asked to show. All of it comes from the URL, so a view can be shared. */
export interface MatrixQuery {
  /** Free text matched against names, ids and categories. */
  q: string
  categories: string[]
  tvl: TvlBand | ''
  /** Minimum number of feeds with data; 0 for any. */
  feedsMin: number
  /** Feeds that must have data, and feeds that must have none. Never what they say. */
  has: string[]
  missing: string[]
  incidents: boolean
  sort: SortKey
}

export const EMPTY_QUERY: MatrixQuery = {
  q: '',
  categories: [],
  tvl: '',
  feedsMin: 0,
  has: [],
  missing: [],
  incidents: false,
  sort: 'tvl-desc',
}

const list = (value: string | null): string[] => (value ? value.split(',').filter(Boolean) : [])
const known = <T extends object>(table: T, key: string): key is Extract<keyof T, string> =>
  Object.hasOwn(table, key)

const isSortKey = (key: string): key is SortKey => Object.hasOwn(SORTS, key)

/** Unknown or stale values in a shared link fall back to the default instead of emptying the table. */
export const readQuery = (params: URLSearchParams): MatrixQuery => {
  const feedIds = feeds.map((feed) => feed.id)
  const sort = params.get('sort') ?? ''
  const tvl = params.get('tvl') ?? ''
  const feedsMin = Number(params.get('feeds'))
  return {
    q: params.get('q') ?? '',
    categories: list(params.get('category')),
    tvl: known(TVL_MIN, tvl) ? tvl : '',
    feedsMin: Number.isInteger(feedsMin) && feedsMin > 0 ? Math.min(feedsMin, feedIds.length) : 0,
    has: list(params.get('has')).filter((id) => feedIds.includes(id)),
    missing: list(params.get('missing')).filter((id) => feedIds.includes(id)),
    incidents: params.get('incidents') === '1',
    // Drop retired sorts; map the short-lived `feed:<id>` URLs to positive-first.
    sort: (() => {
      if (isSortKey(sort)) return sort
      const legacy = /^feed:([^:]+)$/.exec(sort)
      if (legacy?.[1] && feedIds.includes(legacy[1])) return feedSortKey(legacy[1], 'desc')
      return EMPTY_QUERY.sort
    })(),
  }
}

/** Every filter dropped; the search and the order stay, since neither is a filter chip. */
export const withoutFilters = (query: MatrixQuery): MatrixQuery => ({
  ...EMPTY_QUERY,
  q: query.q,
  sort: query.sort,
})

/** The shortest URL for a query: defaults are left out. */
export const writeQuery = (query: MatrixQuery): URLSearchParams => {
  const params = new URLSearchParams()
  const set = (key: string, value: string) => {
    if (value) params.set(key, value)
  }
  set('q', query.q)
  set('category', query.categories.join(','))
  set('tvl', query.tvl)
  set('feeds', query.feedsMin ? String(query.feedsMin) : '')
  set('has', query.has.join(','))
  set('missing', query.missing.join(','))
  set('incidents', query.incidents ? '1' : '')
  set('sort', query.sort === EMPTY_QUERY.sort ? '' : query.sort)
  return params
}

/** One chip per active filter, each carrying the query that is left once it is removed. */
export const filterChips = (query: MatrixQuery): { label: string; without: MatrixQuery }[] => {
  const drop = (values: string[], value: string) => values.filter((other) => other !== value)
  return [
    ...query.categories.map((category) => ({
      label: `Category: ${categoryLabel(category)}`,
      without: { ...query, categories: drop(query.categories, category) },
    })),
    ...(query.tvl
      ? [{ label: `TVL ${TVL_MIN[query.tvl].label}`, without: { ...query, tvl: EMPTY_QUERY.tvl } }]
      : []),
    ...(query.feedsMin
      ? [{ label: `Feeds with data ≥ ${query.feedsMin}`, without: { ...query, feedsMin: 0 } }]
      : []),
    ...query.has.map((id) => ({
      label: `Has data from ${feedName(id)}`,
      without: { ...query, has: drop(query.has, id) },
    })),
    ...query.missing.map((id) => ({
      label: `No data from ${feedName(id)}`,
      without: { ...query, missing: drop(query.missing, id) },
    })),
    ...(query.incidents
      ? [{ label: 'Has reported incidents', without: { ...query, incidents: false } }]
      : []),
  ]
}

/** One version against the filters. Coverage filters look at whether data exists, never at a value. */
export const rowMatches = (row: Row, query: MatrixQuery): boolean => {
  const { protocol } = row
  const needle = query.q.trim().toLowerCase()
  const text = `${protocol.group ?? ''} ${protocol.name} ${protocol.id} ${categoryLabel(
    protocol.category,
  )}`.toLowerCase()
  if (needle && !text.includes(needle)) return false
  if (query.categories.length && !query.categories.includes(protocol.category)) return false
  if (query.tvl) {
    const { min } = TVL_MIN[query.tvl]
    if (row.tvl == null || row.tvl <= min) return false
  }
  if (
    query.feedsMin &&
    dataCount(
      row.feeds,
      feeds.map((feed) => feed.id),
    ) < query.feedsMin
  ) {
    return false
  }
  if (query.has.some((id) => !row.feeds[id])) return false
  if (query.missing.some((id) => row.feeds[id])) return false
  if (query.incidents && !row.incidents?.count) return false
  return true
}

/** Biggest first (or smallest, for `asc`); a missing figure goes last either way. */
const byNumber = (a: number | null, b: number | null, dir: 'asc' | 'desc' = 'desc'): number =>
  a == null || b == null
    ? (a == null ? 1 : 0) - (b == null ? 1 : 0)
    : dir === 'desc'
      ? b - a
      : a - b

/** One feed’s own reading; `desc` is positive first, `asc` is the reverse. */
const byFeedTone = (feedId: string, dir: FeedSortDir) => (a: Group, b: Group) => {
  const delta = TONE_RANK[groupTone(a, feedId)] - TONE_RANK[groupTone(b, feedId)]
  return (dir === 'desc' ? delta : -delta) || byNumber(a.tvl, b.tvl)
}

/**
 * Filter the versions, nest them by protocol and order the groups. Pure: the
 * same rows and query always give the same table.
 */
export const matrixGroups = (rows: Row[], query: MatrixQuery): Group[] => {
  const order = (a: Group, b: Group): number => {
    if (isFeedSort(query.sort)) {
      return byFeedTone(feedIdOfSort(query.sort), feedSortDir(query.sort))(a, b)
    }
    switch (query.sort) {
      case 'tvl-desc':
        return byNumber(a.tvl, b.tvl)
      case 'tvl-asc':
        return byNumber(a.tvl, b.tvl, 'asc')
      case 'name-asc':
        return 0
      case 'name-desc':
        return b.name.localeCompare(a.name)
      case 'incidents-desc':
        return byNumber(a.incidents, b.incidents) || byNumber(a.tvl, b.tvl)
      case 'incidents-asc':
        return byNumber(a.incidents, b.incidents, 'asc') || byNumber(a.tvl, b.tvl)
    }
  }
  return groupRows(rows.filter((row) => rowMatches(row, query))).sort(
    (a, b) => order(a, b) || a.name.localeCompare(b.name),
  )
}
