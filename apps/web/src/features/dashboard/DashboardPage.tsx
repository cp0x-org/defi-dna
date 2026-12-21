import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { IndexBundle } from '@defi-dna/data'
import { useChangelog, useMetrics } from '../../data/useData.ts'
import {
  filterChips,
  matrixGroups,
  readQuery,
  withoutFilters,
  writeQuery,
  type MatrixQuery,
} from './matrix.ts'
import {
  ASSESSMENT_VIEWS,
  COLUMNS,
  readAssessmentView,
  readHiddenColumns,
  writeAssessmentView,
  writeHiddenColumns,
  type AssessmentView,
  type ColumnKey,
} from '../../shared/lib/prefs.ts'
import { feeds } from '../../shared/lib/registry.ts'
import { buildRows, changedWithinDay, groupRows } from './rows.ts'
import {
  LEGEND_SIGNALS,
  SIGNAL_LABELS,
  SIGNAL_TONES,
  TONE_LABELS,
} from '../../shared/lib/status.ts'
import { StatusDot } from '../../shared/ui/Coverage.tsx'
import { FilterDrawer } from './FilterDrawer.tsx'
import { FeedTip } from './FeedTip.tsx'
import { GroupRow } from './GroupRow.tsx'
import { MatrixHead } from './MatrixHead.tsx'
import { PinnedHead } from './PinnedHead.tsx'
import { PopCard } from './PopCard.tsx'
import { POP_LABELS, usePopover } from './usePopover.ts'
import { VersionRow } from './VersionRow.tsx'
import { IconFilters, IconSearch } from '../../shared/ui/Icons.tsx'
import { LoadState } from '../../shared/ui/LoadState.tsx'
import { Anchored, SourceMark } from '../../shared/ui/UI.tsx'

/** Logos of the connected feeds, above the page figures — a quiet “these are our sources”. */
const FeedPromo = () => (
  <ul className="feed-promo" aria-label="Connected risk feeds">
    {feeds
      // EthBeat Crops shares EthBeat’s mark; one logo is enough on this strip.
      .filter((feed) => feed.id !== 'ethbeat-crops')
      .map((feed) => (
        <li key={feed.id}>
          <FeedTip
            label={feed.name}
            to={`/sources#feed-${feed.id}`}
            tip={<strong>{feed.name}</strong>}
            placement="above"
            triggerClassName="feed-promo-mark"
          >
            <SourceMark id={feed.id} />
          </FeedTip>
        </li>
      ))}
  </ul>
)

/** The registry joined with nothing: names and categories without any collected fact. */
const NO_DATA: IndexBundle = { generatedAt: '', rows: [] }
/** Quick entries under the intro: the largest protocols by TVL. */
const QUICK_ENTRIES = 4

/**
 * Files read beside the index that did not arrive. Their columns stay empty
 * because of our failure, and the table says so instead of reading as "none".
 */
export const DataGaps = ({
  metricsError,
  changelogError,
  onRetry,
}: {
  metricsError: string | null
  changelogError: string | null
  onRetry: () => void
}) =>
  metricsError || changelogError ? (
    <div className="data-gaps" role="alert">
      <ul>
        {metricsError ? (
          <li>
            <b>DefiLlama’s incident figures could not be loaded</b>, and neither could the on-chain
            governance readings kept beside them. The Incidents, Timelock and Governance columns are
            empty because of our failure, not because DefiLlama records none or nothing was read.
          </li>
        ) : null}
        {changelogError ? (
          <li>
            <b>The run log could not be loaded.</b> The NEW marks and the “Changes in 24h” figure
            have nothing to show until it is.
          </li>
        ) : null}
      </ul>
      <button className="text-btn" type="button" onClick={onRetry}>
        Try again
      </button>
    </div>
  ) : null

/**
 * The dashboard: one row per protocol version — its size, which feeds publish
 * data about it and how each characterizes it on its own scale, when a feed's
 * value last moved, and what DefiLlama records as incidents. Each feed column
 * is coloured only where that feed's own scale says how to read its value (see
 * lib/status.ts); data without such a reading is neutral, no data is grey.
 * The values themselves stay on the protocol page, in each feed's own words.
 */
export const DashboardPage = ({
  index,
  error,
  onRetry,
}: {
  index: IndexBundle | null
  error: string | null
  onRetry: () => void
}) => {
  const [params, setParams] = useSearchParams()
  const queryKey = params.toString()
  const query = useMemo(() => readQuery(new URLSearchParams(queryKey)), [queryKey])
  const setQuery = (next: MatrixQuery) => setParams(writeQuery(next), { replace: true })

  const metrics = useMetrics()
  const changelog = useChangelog()
  const [now] = useState(() => Date.now())
  const [drawer, setDrawer] = useState(false)
  const [hidden, setHidden] = useState<Set<ColumnKey>>(readHiddenColumns)
  const [view, setView] = useState(readAssessmentView)
  const [columnsMenu, setColumnsMenu] = useState<HTMLElement | null>(null)
  const columnsCard = useRef<HTMLDivElement | null>(null)
  const search = useRef<HTMLInputElement>(null)
  const tableScroll = useRef<HTMLDivElement>(null)
  const { pop, cardRef, target, keepOpen, hideSoon, close } = usePopover(() => {
    setDrawer(false)
    setColumnsMenu(null)
  })

  const rows = useMemo(
    () => buildRows(index ?? NO_DATA, { metrics: metrics.data, changes: changelog.data }),
    [index, metrics.data, changelog.data],
  )
  const groups = useMemo(() => (index ? matrixGroups(rows, query) : []), [index, rows, query])
  const shown = groups.reduce((total, group) => total + group.rows.length, 0)
  const chips = filterChips(query)
  const changesToday = rows.reduce((total, row) => total + changedWithinDay(row, now).length, 0)
  const popRow = pop ? rows.find((row) => row.protocol.id === pop.protocolId) : undefined
  const noIncidentsTitle = metrics.error
    ? 'DefiLlama’s incident list could not be loaded'
    : metrics.data
      ? 'Not collected for this version'
      : 'Loading DefiLlama’s incident list…'
  const noGovernanceTitle = metrics.error
    ? 'The on-chain governance readings could not be loaded'
    : metrics.data
      ? 'Nothing read on-chain for this version'
      : 'Loading the on-chain governance readings…'

  // "/" jumps to the search, as on most data tables. The physical key, not the
  // character: on a Cyrillic layout the same key types "." Esc belongs to the popover.
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName ?? '')
      const plain = !event.ctrlKey && !event.metaKey && !event.altKey
      if (event.code === 'Slash' && plain && !typing) {
        event.preventDefault()
        search.current?.focus()
      }
    }
    document.addEventListener('keydown', keys)
    return () => document.removeEventListener('keydown', keys)
  }, [])

  // The columns menu closes on a click anywhere else.
  useEffect(() => {
    if (!columnsMenu) return
    const outside = (event: PointerEvent) => {
      const node = event.target as Node
      if (!columnsMenu.contains(node) && !columnsCard.current?.contains(node)) {
        setColumnsMenu(null)
      }
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [columnsMenu])

  const show = (key: ColumnKey) => !hidden.has(key)
  const toggleColumn = (key: ColumnKey, shown: boolean) => {
    const next = new Set(hidden)
    if (shown) next.delete(key)
    else next.add(key)
    setHidden(next)
    writeHiddenColumns(next)
  }
  const chooseView = (next: AssessmentView) => {
    setView(next)
    writeAssessmentView(next)
  }

  // A newcomer's way in: the largest protocols, by a measured size, never by a rating.
  const largest = groupRows(rows)
    .filter((group) => group.tvl != null)
    .sort((a, b) => (b.tvl ?? 0) - (a.tvl ?? 0))
    .slice(0, QUICK_ENTRIES)

  const rowProps = {
    now,
    noIncidentsTitle,
    noGovernanceTitle,
    popTarget: target,
    show,
    view,
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Protocols</h1>
          <p>
            Compare independent risk assessments of Ethereum mainnet protocols. Each feed uses its
            own scale. <strong>DeFi DNA does not assign scores.</strong>
          </p>
          {largest.length > 0 ? (
            <p className="quick">
              Largest by TVL:{' '}
              {largest.map((group, k) => (
                <Fragment key={group.key}>
                  {k > 0 ? ' · ' : ''}
                  <Link to={`/protocol/${group.rows[0]?.protocol.id}`}>{group.name}</Link>
                </Fragment>
              ))}
            </p>
          ) : null}
        </div>
        <div className="page-head-aside">
          <FeedPromo />
          <dl className="ph-stats">
            <div>
              <dt>DeFi protocols</dt>
              <dd>{groupRows(rows).length}</dd>
            </div>
            <div>
              <dt>Risk feeds</dt>
              <dd>{feeds.length}</dd>
            </div>
            <div>
              <dt>Changes in 24h</dt>
              <dd>
                {index && changelog.data ? (
                  <Link className="ph-stat-link" to="/changelog">
                    {changesToday}
                  </Link>
                ) : (
                  '—'
                )}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="panel">
        <div className="toolbar">
          <label className="search">
            <IconSearch />
            <input
              ref={search}
              type="search"
              placeholder="Search protocols or categories"
              autoComplete="off"
              aria-label="Search protocols"
              value={query.q}
              onChange={(event) => setQuery({ ...query, q: event.target.value })}
            />
          </label>
          <button
            className="btn"
            type="button"
            aria-expanded={drawer}
            aria-controls="filters"
            onClick={() => {
              close()
              setColumnsMenu(null)
              setDrawer(true)
            }}
          >
            <IconFilters />
            Filters
            {chips.length > 0 ? <span className="badge">{chips.length}</span> : null}
          </button>
          <button
            className="btn"
            type="button"
            aria-expanded={columnsMenu != null}
            aria-haspopup="dialog"
            onClick={(event) => {
              close()
              setColumnsMenu(columnsMenu ? null : event.currentTarget)
            }}
          >
            Columns
            {hidden.size > 0 ? <span className="badge">{hidden.size} hidden</span> : null}
          </button>
          <div className="layout-switch">
            <div className="seg" role="group" aria-label="Assessment layout">
              {ASSESSMENT_VIEWS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={view === id ? 'on' : undefined}
                  aria-pressed={view === id}
                  onClick={() => chooseView(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {/* The count appears only once a filter or the search has narrowed the table. */}
          <span className="result-count" aria-live="polite">
            {!index ? (
              'Data not loaded'
            ) : shown === rows.length ? null : (
              <>
                Showing <strong>{shown}</strong> of {rows.length} protocol versions
              </>
            )}
          </span>
        </div>

        {chips.length > 0 ? (
          <div className="chips-row">
            {chips.map((chip) => (
              <span className="fchip" key={chip.label}>
                {chip.label}
                <button
                  type="button"
                  aria-label={`Remove ${chip.label}`}
                  onClick={() => setQuery(chip.without)}
                >
                  ×
                </button>
              </span>
            ))}
            <button
              className="text-btn"
              type="button"
              onClick={() => setQuery(withoutFilters(query))}
            >
              Clear all
            </button>
          </div>
        ) : null}

        {index ? (
          <DataGaps
            metricsError={metrics.error}
            changelogError={changelog.error}
            onRetry={() => {
              if (metrics.error) metrics.retry()
              if (changelog.error) changelog.retry()
            }}
          />
        ) : null}

        <div
          className="table-scroll"
          role="region"
          aria-label="Protocols"
          tabIndex={0}
          ref={tableScroll}
        >
          <table className="grid">
            <caption className="sr-only">
              {index
                ? `${shown} protocol versions: size, the governance timelock and the bodies that decide as read on-chain, one Risk feeds column for each feed that publishes something, coloured on that feed’s own scale, and incidents recorded by DefiLlama.`
                : 'The table is empty: the dataset is not loaded.'}
            </caption>
            <MatrixHead query={query} onSort={(sort) => setQuery({ ...query, sort })} show={show} />
            <tbody>
              {groups.map((group) =>
                group.rows.length === 1 && group.rows[0] ? (
                  <VersionRow
                    key={group.rows[0].protocol.id}
                    row={group.rows[0]}
                    nested={false}
                    {...rowProps}
                  />
                ) : (
                  <Fragment key={group.key}>
                    <GroupRow group={group} show={show} />
                    {group.rows.map((row) => (
                      <VersionRow key={row.protocol.id} row={row} nested {...rowProps} />
                    ))}
                  </Fragment>
                ),
              )}
            </tbody>
          </table>
        </div>
        <PinnedHead
          scroller={tableScroll}
          query={query}
          onSort={(sort) => setQuery({ ...query, sort })}
          show={show}
        />

        {!index ? (
          // The table stays empty and says why: an empty table must never read as "no risk found".
          <LoadState
            error={error}
            onRetry={onRetry}
            failed="The dataset could not be loaded"
            loading="Loading the latest collected data…"
            help={
              <p>
                Running locally? Copy the published data with <code>npm run pull</code>, or collect
                it with <code>npm run refresh</code>.
              </p>
            }
          >
            The table stays empty until it is. An empty table here means no data, not &ldquo;no risk
            found&rdquo;.
          </LoadState>
        ) : groups.length === 0 ? (
          <div className="empty">
            <strong>No matching protocols</strong>
            <div>
              {/* The search alone can empty the table, so this one clears it too. */}
              <button
                className="text-btn"
                type="button"
                onClick={() => setQuery({ ...withoutFilters(query), q: '' })}
              >
                {query.q ? 'Clear search and filters' : 'Clear all filters'}
              </button>
            </div>
          </div>
        ) : null}

        <div className="table-foot">
          <div className="legend">
            <span className="lg-title">Colours</span>
            {LEGEND_SIGNALS.map((signal) => (
              <span key={signal}>
                <StatusDot tone={SIGNAL_TONES[signal]} />
                {SIGNAL_LABELS[signal]}
              </span>
            ))}
            <span>
              <StatusDot tone="none" />
              {TONE_LABELS.none}
            </span>
            <span>
              <StatusDot tone="neu" partial />
              Partial
            </span>
            <span>
              <StatusDot tone="error" />
              {TONE_LABELS.error}
            </span>
            <span>
              Colours follow each feed’s own scale. Neutral includes data without a rating. “No
              data” means the feed has not covered the version. A half dot means the feed assesses
              vaults, not the protocol itself.
            </span>
          </div>
        </div>
      </div>

      {columnsMenu ? (
        <Anchored anchor={columnsMenu} label="Columns" cardRef={columnsCard}>
          <div className="pop-h">
            <strong>Columns</strong>
          </div>
          <div className="pop-sub">
            Protocol column is always visible. Preferences are saved in this browser.
          </div>
          <ul className="pop-list columns">
            {(Object.keys(COLUMNS) as ColumnKey[]).map((key) => (
              <li key={key}>
                <label className="cb">
                  <input
                    type="checkbox"
                    checked={show(key)}
                    onChange={(event) => toggleColumn(key, event.target.checked)}
                  />
                  {COLUMNS[key]}
                </label>
              </li>
            ))}
          </ul>
        </Anchored>
      ) : null}

      {pop && popRow ? (
        <Anchored
          anchor={pop.anchor}
          cardRef={cardRef}
          label={POP_LABELS[pop.kind]}
          onMouseEnter={keepOpen}
          onMouseLeave={() => {
            if (!pop.pinned) hideSoon()
          }}
        >
          <PopCard kind={pop.kind} row={popRow} pinned={pop.pinned} now={now} onClose={close} />
        </Anchored>
      ) : null}

      <FilterDrawer
        open={drawer}
        query={query}
        rows={rows}
        shown={index ? shown : 0}
        onChange={setQuery}
        onClose={() => setDrawer(false)}
      />
    </div>
  )
}
