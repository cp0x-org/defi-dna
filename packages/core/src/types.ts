/**
 * Every shape the pipeline and the frontend share.
 *
 * The rule behind all of them: we store what a feed published, plus where and
 * when we read it. Feeds measure different things — one grades a protocol,
 * another grades the vaults inside it — so nothing here converts one feed's
 * value into another's, and nothing computes a score of our own.
 */

/**
 * A protocol version we track. One row on the dashboard.
 *
 * Versions are separate protocols: sources file Aave v3 and v4 separately, so
 * we collect them separately. `group` only nests the rows for reading — no
 * value is ever carried from one version to another.
 */
export interface Protocol {
  id: string
  name: string
  /** Display grouping: "Aave", "Uniswap". Rows without one stand alone. */
  group?: string
  /** Free label, shown as published: "lending", "dex", "yield", ... */
  category: string
  website?: string
  description?: string
}

/**
 * What a feed's values are about. A feed that grades vaults says nothing about
 * the protocol as a whole, and the dashboard says so next to every value.
 */
export const ASSESSED_OBJECTS = [
  'protocol',
  'deployment',
  'vault',
  'vault-protocol',
  'pool',
  'asset',
  'research',
] as const
export type AssessedObject = (typeof ASSESSED_OBJECTS)[number]

/**
 * A risk feed: one column on the dashboard.
 *
 * Hand-maintained in adapters/feeds/<id>/feed.json, next to the adapter that
 * reads it, and imported by the frontend at build time.
 */
export interface Feed {
  id: string
  name: string
  /** Two or three words for the column header: "Decentralization", "Vault risk". */
  topic: string
  /** What the feed assesses and how it produces its readings. */
  focus: string
  /** Short card description when the full explanation belongs in the methodology. */
  shortFocus?: string
  /** The object the feed assesses: the protocol, each deployment, individual vaults, ... */
  assesses: AssessedObject
  homepage: string
  methodologyUrl?: string
  /** false: the feed is not collected and does not appear. */
  enabled: boolean
  /** Links the feed asks to show on its card: an icon each, the title on hover. */
  links?: FeedLink[]
  /** How the feed's own published scale reads, when it says. Absent: no colour beyond neutral. */
  status?: StatusRule
  /**
   * The same, applied to each entry of `details` — for a feed that grades parts
   * of its assessment on its own scale and publishes no grade for the whole.
   */
  detailStatus?: StatusRule
}

export interface FeedLink {
  url: string
  title: string
}

/** The feed's own characterization of a value, never ours. */
export const READINGS = ['positive', 'neutral', 'negative'] as const
export type Reading = (typeof READINGS)[number]

/**
 * How to read a feed's headline as the feed itself characterizes it — its own
 * colour band, risk level word or graded band, each of which the feed defines.
 * Declared only where the feed publishes that meaning; we set no threshold.
 */
export interface StatusRule {
  /** One sentence for readers: what the feed publishes and how it reads. Shown next to the colour. */
  rule: string
  /** Compact legend beside a protocol's assessment. The full rule stays on Risk feeds. */
  shortRule?: string
  /**
   * A regular expression over the headline `value`; its first group is the
   * feed's own word or band, or, with `bands`, its score.
   */
  match: string
  /** That word or band, lower-case, to a reading on the shared scale. Anything else stays neutral. */
  values?: Record<string, Reading>
  /**
   * DeFi DNA's cut points on the score the feed publishes, lowest first, set
   * instead of `values`: a score reads as the last band it reaches, and below
   * the first band it gives no reading.
   */
  bands?: StatusBand[]
  /**
   * How the page words a headline whose band word the colour already carries
   * (`43 · red` → `Score: 43`, the number in the band's colour). The stored
   * `value` is never changed; this only decides what is drawn.
   */
  display?: StatusDisplay
}

export interface StatusDisplay {
  /** The word before the figure, the feed's own name for it. */
  label: string
  /** A regular expression over the headline `value`; its first group is the figure shown. */
  match: string
}

export interface StatusBand {
  /** The lowest score in the band, included. */
  from: number
  reading: Reading
}

/**
 * An independent measurement: a quantity, never a verdict.
 * Hand-maintained in adapters/metrics/<id>/metric.json.
 */
export interface Metric {
  id: string
  name: string
  homepage: string
  /**
   * `incidents`: the metric publishes an incident list (`extra.incidents`).
   * Each such source gets its own tab on the protocol page; their lists and
   * counts are never merged.
   */
  kind?: 'incidents'
  /** Credit line the source's licence asks for, shown with its data. */
  attribution?: string
  /** The licence the source publishes its data under. */
  licenseUrl?: string
}

/** A named part of an assessment, in the feed's own words. */
export interface Detail {
  name: string
  value: string
  description?: string
}

/** A finding a feed reports, with its own severity and category. */
export interface Finding {
  title: string
  severity: string | null
  category: string | null
  description: string | null
}

/**
 * One body that decides, as the governance contracts read report it: a token
 * vote (a governor or an Aragon voting app), a multisig (a Safe), a single key
 * (an EOA holding a role) or a holder veto such as Lido's Dual Governance.
 */
export interface ExtraGovernanceBody {
  /** The contract's label, or the role a holder was found behind. */
  name: string
  address: string
  kind: 'token-vote' | 'multisig' | 'eoa' | 'veto'
  /** token-vote and veto: the token that votes. */
  token?: string
  /** multisig: signatures required, and how many signers there are. */
  threshold?: number
  signers?: number
}

/**
 * One incident as one source lists it. Incident sources are never merged: the
 * same event in two sources is two records, each with its own figures.
 */
export interface ExtraIncident {
  date: string
  /** The source's own name for the target, verbatim. */
  name: string
  /** Only a USD figure the source published; never converted from a token amount. */
  amountUsd: number | null
  classification: string
  /** A second label, where the source has one. */
  technique?: string
  returnedFunds: number | null
  source: string | null
  /** Stable within the source: the same incident keeps it from run to run. */
  id?: string
  /** The loss as the source wrote it ("~$2M", "3,008 USDT"), when that is short. */
  lossText?: string
  /**
   * Short labels the source gives this incident, verbatim: its own id, the
   * chains it lists, its evidence grade. Never a label of ours.
   */
  details?: Detail[]
}

export interface ExtraTvlComponent {
  id: string
  name: string
  tvl: number | null
}

/**
 * What a metric adds beyond its number, in the shapes the protocol page can
 * render. Only metrics carry it: a feed's data goes into `blocks`. A new shape
 * needs a type here, a schema entry and a component.
 */
export interface MetricExtra {
  /** Facts about the record in the source's own terms: "Timelock delay: 2 days". */
  facts?: Detail[]
  incidents?: ExtraIncident[]
  components?: ExtraTvlComponent[]
  /** Who decides, as the governance metric read it: token votes, multisigs with their thresholds, single keys. */
  bodies?: ExtraGovernanceBody[]
  /** Optional source-supplied paragraphs; never synthesized by us. */
  text?: string[]
}

/** A cell of a `table` block: text as published, a number the column formats, or nothing. */
export type TableCell = string | number | null

export interface TableColumn {
  /** Names the field of each row this column shows. */
  key: string
  label: string
  /**
   * `usd`: the number is dollars, shown compact. `bar`: the number is shown as
   * it is, with a bar beside it. Without a format a number is shown as it is.
   */
  format?: 'usd' | 'bar'
  /**
   * `bar` only: the top of the feed's own scale, so a bar's length reads against
   * the scale the feed publishes. Without it the bars are drawn against the
   * largest value in the column.
   */
  max?: number
  /** The key of the row field that holds the URL this column's text links to. */
  href?: string
}

export interface BarItem {
  label: string
  /** Only the bar's length is drawn from it, against the largest value in the block. */
  value: number
  /** The figure as the reader should see it, in the feed's own terms: "$3.79B", "18.2%". */
  display: string
  href?: string
}

/** What every block may carry. `note` is scope or provenance, never our reading of the data. */
interface BlockBase {
  title?: string
  note?: string
}

/** Name/value pairs in the feed's own terms. */
export interface FactsBlock extends BlockBase {
  type: 'facts'
  items: Detail[]
}

/** Paragraphs the feed supplied for information that has no more specific shape. */
export interface TextBlock extends BlockBase {
  type: 'text'
  paragraphs: string[]
}

/** Findings the feed reports, with its own severity and category. */
export interface FindingsBlock extends BlockBase {
  type: 'findings'
  items: Finding[]
}

/** Rows the feed publishes in a table: vaults, audits, admins. */
export interface TableBlock extends BlockBase {
  type: 'table'
  columns: TableColumn[]
  rows: Record<string, TableCell>[]
}

/**
 * A bar chart of what the feed publishes as a distribution. `scale` says what
 * the bars measure in the feed's words; bars are neutral in colour and are
 * never drawn against another block's or another feed's. `max` is the top of
 * the feed's own scale when it publishes one (a score out of 100); without it
 * the bars are drawn against the largest one in the block.
 */
export interface BarsBlock extends BlockBase {
  type: 'bars'
  scale: string
  max?: number
  items: BarItem[]
}

/**
 * One block of a feed's own data on the protocol page, drawn by the component
 * for its `type`. A new way to show data is a new member here, a definition in
 * schemas/protocol-record.schema.json and one component.
 */
export type FeedBlock = FactsBlock | TextBlock | FindingsBlock | TableBlock | BarsBlock

/**
 * What a feed adapter returns for one protocol. Every field is optional
 * because every feed publishes something different.
 */
export interface FeedResult {
  /** The feed's headline value, verbatim: "20 admins · $116M capital at risk", "4.8/10 · medium". */
  value?: string
  /** The feed's own text about the protocol. */
  summary?: string
  /** Dimensions, vaults, sub-scores — whatever the feed breaks its assessment into. */
  details?: Detail[]
  /** When the feed itself last updated this assessment — not our fetch time. */
  updatedAt?: string
  /** The feed's page for this protocol. */
  url?: string
  /** What the data covers, or why there is none. */
  note?: string
  /** The feed's data in the shapes the protocol page draws, in the order it shows them. */
  blocks?: FeedBlock[]
}

/** One protocol × one feed, as stored in data/protocols/<id>.json. */
export interface FeedData extends FeedResult {
  /** `ok` — the feed has data; `none` — it has none; `error` — we failed to read it. */
  status: 'ok' | 'none' | 'error'
  /**
   * The run that last changed this cell. Content that stayed the same keeps
   * its earlier time, so a record changes only when a feed's content does and
   * the git history of the data is the history of what the feeds published.
   */
  since: string
}

/** An independent measurement (TVL, incidents) — a quantity, never a verdict. */
export interface MetricResult {
  value: number | null
  updatedAt?: string
  url?: string
  note?: string
  extra?: MetricExtra
}

export interface MetricData extends MetricResult {
  /** When we read it. Metrics move daily, so this is refreshed on every run. */
  fetchedAt: string
}

/**
 * data/protocols/<id>.json — what every feed published about one protocol.
 *
 * Generated, and generated only: the protocol's name, group and description are
 * hand-maintained in registry/protocols.json and never copied in here. The
 * file changes only when a feed's content does; measured quantities, which
 * move every day, live in data/metrics.json.
 */
export interface ProtocolRecord {
  protocolId: string
  /** Keyed by feed id. */
  feeds: Record<string, FeedData>
}

/** data/metrics.json — measured quantities for every protocol, by protocol id then metric id. */
export type MetricsFile = Record<string, Record<string, MetricData>>

/** What the protocol page renders: the record joined with the protocol's metrics. */
export interface ProtocolDetail extends ProtocolRecord {
  /** Keyed by metric id: `tvl`, `incidents`. null when metrics.json could not be read. */
  metrics: Record<string, MetricData> | null
}

/** When we last read a source. Facts about this pipeline, never about a protocol. */
export interface SourceStatus {
  /** The last run that tried the source. */
  lastRunAt?: string
  /** The last run that read it without a failure. */
  lastOkAt?: string
  /** Why the last run fell short, when it did. */
  note?: string
}

/** data/status.json — the last run, and when each source was last read. */
export interface RunStatus {
  generatedAt: string
  sources: Record<string, SourceStatus>
}

/**
 * The few lines of one feed's cell that the dashboard's hover tip quotes, so
 * the tip can say why a dot has its colour without loading the protocol file.
 * Every string is the feed's own, copied as published (the summary cut at a
 * word, never reworded); nothing here is computed from it.
 */
export interface FeedBrief {
  /** The feed's headline value: its overall reading where it publishes one. */
  value: string
  /** The first parts of its assessment, in the feed's order: name and value as published. */
  details?: Pick<Detail, 'name' | 'value'>[]
  /** How many parts the feed lists beyond `details`; the protocol page has them all. */
  more?: number
  /** The start of the feed's own text about the protocol. */
  summary?: string
}

/**
 * One dashboard row, as generated.
 *
 * It carries the TVL figure and, per feed, whether data exists, how the feed
 * itself reads its value and a short quote of what it published (`briefs`).
 * Names and grouping come from the hand-maintained registry. Feeds assess
 * different things on different scales, so a row never puts them side by side:
 * each brief stays under its own feed.
 */
export interface IndexRow {
  id: string
  tvl: number | null
  /** feed id -> true when that feed has data for this protocol. */
  feeds: Record<string, boolean>
  /** Feed ids whose read failed for this protocol with no earlier value to keep: the dashboard shows a collection error there, not a gap. Absent when there are none; older bundles have no field at all. */
  errors?: string[]
  /**
   * feed id -> the feed's own reading of its headline, where its feed.json
   * states how its scale reads. Absent for a feed with no data or no reading.
   * Older bundles have no field at all; read that as "no reading".
   */
  readings?: Record<string, Reading>
  /**
   * feed id -> a short quote of the feed's cell, for the hover tip. Absent for
   * a feed with no data. Older bundles have no field at all; read that as
   * "nothing to quote" and show the tip without it.
   */
  briefs?: Record<string, FeedBrief>
}

/** data/index.json — one request, everything the dashboard needs at runtime. */
export interface IndexBundle {
  /** When the data was collected. */
  generatedAt: string
  /** When each feed and metric was last read; absent when the run status is not available. */
  sources?: Record<string, SourceStatus>
  rows: IndexRow[]
}

/** One line of data/changelog.json: a feed's value moved between two runs. */
export interface Change {
  ts: string
  protocolId: string
  protocolName: string
  feedId: string
  from: string | null
  to: string | null
}

/* ------------------------------------------------------- adapter contract */

/**
 * adapters/<kind>/<id>/mapping.json, normalized: our protocol id -> the
 * source's own id(s) for it. Every value is a list, and every key was checked
 * against registry/protocols.json when the registry loaded.
 */
export type Mapping = Record<string, string[]>

export interface FetchOptions {
  /** How long a cached response stays usable. Default: one hour. */
  ttlSeconds?: number
  /** Ask for the first bytes only — some sources publish very large files. */
  rangeBytes?: [number, number]
  /** Treat 404 as an empty body instead of an error. */
  allowNotFound?: boolean
  /**
   * Extra request headers, such as a bearer token. A function is called only
   * when the request really goes to the network, so a cached or offline read
   * never mints a credential. Headers take no part in the cache key.
   */
  headers?: () => Promise<Record<string, string>>
}

/**
 * Options of a POST. With `ttlSeconds` the response is cached on disk under the
 * URL and the body, like a GET, so a query API (GraphQL) replays offline and
 * serves fixtures; without it the response never touches the disk.
 */
export type PostOptions = Pick<FetchOptions, 'ttlSeconds' | 'headers'>

/**
 * Everything an adapter is allowed to touch. Adapters never call `fetch`
 * themselves — going through the context is what gives us the HTTP cache and
 * offline runs.
 */
export interface AdapterContext {
  getJson<T>(url: string, options?: FetchOptions): Promise<T>
  getText(url: string, options?: FetchOptions): Promise<string>
  /**
   * POST a JSON body and read JSON back. Without `ttlSeconds` it is never
   * cached: that form exchanges credentials. With it, the response is cached
   * like a GET, for an API that answers queries only to POST.
   */
  postJson<T>(url: string, body: unknown, options?: PostOptions): Promise<T>
  /** This adapter's mapping.json. Empty when the folder has none. */
  mapping: Mapping
  log(message: string): void
  now: Date
}

/**
 * One source of data. The folder it lives in names it:
 * `adapters/feeds/<id>` for a column, `adapters/metrics/<id>` for a measurement.
 *
 * `Prepared` is whatever `prepare()` returns; declare it (`FeedAdapter<Map<…>>`)
 * and `collect()` receives it typed.
 */
export interface Adapter<Result, Prepared = unknown> {
  id: string
  /**
   * Environment variables the source needs, such as an API key. When one is
   * missing the adapter is skipped for the run — its column keeps the previous
   * values and the run reports it once. `--offline` reads need no secret.
   */
  secrets?: string[]
  /**
   * Runs once per run. Fetch a listing here instead of once per protocol. If
   * it throws, collect() is not called: the whole column keeps the previous
   * run's values and the failure is reported once.
   */
  prepare?(ctx: AdapterContext): Promise<Prepared>
  /**
   * Read one protocol. Return null when the source has nothing for it — that is
   * a normal answer, not a failure. Throw when the source could not be read.
   */
  collect(args: {
    protocol: Protocol
    ctx: AdapterContext
    prepared: Prepared
  }): Promise<Result | null>
}

export type FeedAdapter<Prepared = unknown> = Adapter<FeedResult, Prepared>
export type MetricAdapter<Prepared = unknown> = Adapter<MetricResult, Prepared>
