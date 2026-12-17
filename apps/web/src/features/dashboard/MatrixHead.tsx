import { feedSortDir, feedSortKey, isFeedSort, type MatrixQuery, type SortKey } from './matrix.ts'
import type { AssessmentView, ColumnKey } from '../../shared/lib/prefs.ts'
import { feeds } from '../../shared/lib/registry.ts'
import { Info, SourceMark } from '../../shared/ui/UI.tsx'
import { FeedTip } from './FeedTip.tsx'

/** The feeds this column can show. Icons stay in the header tip, not in every row. */
export const RiskFeedList = () => (
  <ul className="assess-feed-list">
    {feeds.map((feed) => (
      <li key={feed.id}>
        <SourceMark id={feed.id} />
        <span>{feed.name}</span>
      </li>
    ))}
  </ul>
)

/** The header row: one sortable column per fact, each with its definition behind a "?". */
export const MatrixHead = ({
  query,
  onSort,
  show,
  view = 'columns',
}: {
  query: MatrixQuery
  onSort: (sort: SortKey) => void
  /** Whether the visitor keeps a column in the table; the protocol column always stays. */
  show: (key: ColumnKey) => boolean
  /** `columns` is one header per feed. The other layouts share one Risk feeds header. */
  view?: AssessmentView
}) => {
  /** First click applies `key`; a second click on the same column flips to `alternate`. */
  const sortButton = (key: SortKey, label: string, alternate: SortKey) => {
    const active = query.sort === key || query.sort === alternate
    return (
      <button
        type="button"
        className={`th-sort${active ? ' sorted' : ''}`}
        onClick={() => onSort(query.sort === key ? alternate : key)}
      >
        {label}{' '}
        <span className="arr" aria-hidden="true">
          {query.sort === alternate ? '↑' : active ? '↓' : '↕'}
        </span>
      </button>
    )
  }
  const ariaSort = (...keys: SortKey[]) =>
    keys.includes(query.sort)
      ? query.sort.endsWith('asc') || (isFeedSort(query.sort) && feedSortDir(query.sort) === 'asc')
        ? ('ascending' as const)
        : ('descending' as const)
      : undefined

  return (
    <thead>
      <tr className="cols">
        <th aria-sort={ariaSort('name-asc', 'name-desc')}>
          {sortButton('name-asc', 'Protocol', 'name-desc')}
        </th>
        {show('category') ? <th>Category</th> : null}
        {show('tvl') ? (
          <th className="num" aria-sort={ariaSort('tvl-desc', 'tvl-asc')}>
            {sortButton('tvl-desc', 'TVL', 'tvl-asc')}
          </th>
        ) : null}
        {show('timelock') ? (
          <th className="num">
            Timelock
            <Info label="Timelock">
              The delay the protocol’s governance executor — its timelock contract — enforces
              between scheduling a decision and executing it, read from that contract on Ethereum
              mainnet. The contract and the view it was read with are named on the protocol page. A
              dash means no timelock is among the contracts read, or nothing was read for this
              version.
            </Info>
          </th>
        ) : null}
        {show('governance') ? (
          <th>
            Governance
            <Info label="Governance">
              Who decides, as the governance contracts read on-chain report it, one line per body: a
              token vote (a governor or an Aragon voting app, named by its token), a multisig as
              “signatures required of signers” (the threshold the Safe reports and the size of its
              owner list), a single key as EOA, or a holder veto. Only contracts we read are listed;
              a protocol may have more. Each is linked to Etherscan on the protocol page.
            </Info>
          </th>
        ) : null}
        {show('coverage') && view !== 'columns' ? (
          <th className="assess-col">
            <FeedTip
              label="Risk feeds"
              triggerClassName="assess-head"
              placement="above"
              tip={<RiskFeedList />}
            >
              Risk feeds
            </FeedTip>
          </th>
        ) : null}
        {show('coverage') && view === 'columns'
          ? feeds.map((feed) => {
              const primary = feedSortKey(feed.id, 'desc')
              const reverse = feedSortKey(feed.id, 'asc')
              const active = query.sort === primary || query.sort === reverse
              const reversed = query.sort === reverse
              return (
                <th
                  key={feed.id}
                  className="feed-col"
                  aria-sort={active ? (reversed ? 'ascending' : 'descending') : undefined}
                >
                  <FeedTip
                    label={`Sort by ${feed.name}${reversed ? ', no data first' : ', positive first'}`}
                    triggerClassName={`th-sort feed-head${active ? ' sorted' : ''}`}
                    tip={<strong>{feed.name}</strong>}
                    placement="above"
                    onTriggerClick={() => onSort(query.sort === primary ? reverse : primary)}
                  >
                    <SourceMark id={feed.id} />
                    <span className="arr" aria-hidden="true">
                      {reversed ? '↑' : active ? '↓' : '↕'}
                    </span>
                  </FeedTip>
                </th>
              )
            })
          : null}
        {show('incidents') ? (
          <th aria-sort={ariaSort('incidents-desc', 'incidents-asc')}>
            {sortButton('incidents-desc', 'Incidents (DefiLlama)', 'incidents-asc')}
            <Info label="Incidents (DefiLlama)">
              Incidents recorded by DefiLlama for this version. Only DefiLlama’s list is counted
              here; other incident sources are shown separately on the protocol page and are never
              added to this number.
            </Info>
          </th>
        ) : null}
      </tr>
    </thead>
  )
}
