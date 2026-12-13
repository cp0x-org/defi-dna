import { openRelease, type Release } from '@defi-dna/core/release'
import type {
  Change,
  IndexBundle,
  MetricsFile,
  ProtocolDetail,
  ProtocolRecord,
} from '@defi-dna/core/types'

export type {
  AssessedObject,
  BarItem,
  BarsBlock,
  Change,
  Detail,
  ExtraIncident,
  ExtraGovernanceBody,
  ExtraTvlComponent,
  FactsBlock,
  Feed,
  FeedBlock,
  FeedBrief,
  FeedData,
  Finding,
  FindingsBlock,
  IndexBundle,
  IndexRow,
  Metric,
  MetricData,
  MetricExtra,
  MetricsFile,
  Protocol,
  ProtocolDetail,
  ProtocolRecord,
  Reading,
  SourceStatus,
  StatusRule,
  TableBlock,
  TableCell,
  TableColumn,
  TextBlock,
} from '@defi-dna/core/types'
export { formatDuration, formatUsd } from '@defi-dna/core/format'
export { readStatus, readValue, statusWord } from '@defi-dna/core/status'

/**
 * The read side of the data layer: the generated files, fetched at runtime.
 *
 * Where they live is itself runtime configuration. `config.json` is fetched
 * first and names the base URL, so one build can read the data sitting next to
 * it, or read it straight from the repository on GitHub, without rebuilding.
 *
 * Everything hand-maintained — protocol names, feed descriptions — is compiled
 * into the app instead; see the frontend's own registry module.
 */

let configUrl = '/config.json'
let current: Promise<Release> | null = null
let selected: string | null = null
const observers = new Set<() => void>()
export const selectedReleaseId = () => selected
export const subscribeRelease = (observer: () => void) => {
  observers.add(observer)
  return () => {
    observers.delete(observer)
  }
}
const select = (id: string | null) => {
  if (id === selected) return
  selected = id
  for (const observer of observers) observer()
}

export const configureDataClient = (options: { configUrl: string }): void => {
  configUrl = options.configUrl
  current = null
  cache.clear()
  select(null)
}

const getJson = async <T>(url: string): Promise<T> => {
  const response = await fetch(url, { headers: { accept: 'application/json' } })
  if (!response.ok) throw new Error(`${response.status} while loading ${url}`)
  return (await response.json()) as T
}

/** Keep one release per page even when several requests start concurrently. */
const release = (): Promise<Release> => {
  if (current) return current
  const config = configUrl
  const pending = getJson<{ dataUrl?: string }>(config)
    .catch(() => ({}) as { dataUrl?: string })
    .then(({ dataUrl }) =>
      openRelease(new URL(dataUrl?.trim() || './data', new URL(config, location.href)).href),
    )
  current = pending
  void pending.then(
    (chosen) => {
      if (current === pending) select(chosen.id)
    },
    () => {
      if (current === pending) current = null
    },
  )
  return pending
}

export const loadReleaseId = (): Promise<string> => release().then((result) => result.id)

const cache = new Map<string, Promise<unknown>>()

/**
 * Cached for the lifetime of the page: the data is a static snapshot. A failed
 * request is forgotten, so asking again retries it.
 */
const load = <T>(file: string): Promise<T> => {
  const existing = cache.get(file) as Promise<T> | undefined
  if (existing) return existing
  const promise = release().then(async (chosen) => {
    const text = await chosen.read(file)
    if (text === null) throw new Error('Missing ' + file + ' in release ' + chosen.id)
    return JSON.parse(text) as T
  })
  cache.set(file, promise)
  promise.catch(() => {
    if (cache.get(file) === promise) cache.delete(file)
  })
  return promise
}

/** Coverage for every protocol, with a short quote of each feed's cell: one request. */
export const loadIndex = (): Promise<IndexBundle> => load<IndexBundle>('index.json')

/** Measured quantities for every protocol: one small file that moves every day. */
export const loadMetrics = (): Promise<MetricsFile> => load<MetricsFile>('metrics.json')

/**
 * Everything we collected about one protocol, loaded when its page opens.
 * Metrics we could not read leave `metrics` null — never an empty set, which
 * would read as "nothing measured".
 */
export const loadProtocol = (id: string): Promise<ProtocolDetail> =>
  Promise.all([load<ProtocolRecord>(`protocols/${id}.json`), loadMetrics().catch(() => null)]).then(
    ([record, metrics]) => ({ ...record, metrics: metrics ? (metrics[id] ?? {}) : null }),
  )

/** A log we could not read is reported as such — never as an empty log. */
export const loadChangelog = (): Promise<Change[]> => load<Change[]>('changelog.json')
