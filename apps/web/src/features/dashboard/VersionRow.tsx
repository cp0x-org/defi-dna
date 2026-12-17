import { Link, useNavigate } from 'react-router-dom'
import type { AssessmentView, ColumnKey } from '../../shared/lib/prefs.ts'
import { feeds } from '../../shared/lib/registry.ts'
import { changedWithinDay, type Row } from './rows.ts'
import { categoryLabel, dateInfo, formatUsd } from '../../shared/lib/view.ts'
import { ProtocolAvatar } from '../../shared/ui/UI.tsx'
import { AssessmentCell } from './AssessmentCell.tsx'
import { FeedReadingCell } from './FeedReadingCell.tsx'
import { GovernanceCell, TimelockCell } from './GovernanceCells.tsx'
import type { PopKind, PopTarget } from './usePopover.ts'

/** One protocol version. The whole row opens the protocol page; the buttons open cards instead. */
export const VersionRow = ({
  row,
  nested,
  now,
  noIncidentsTitle,
  noGovernanceTitle,
  popTarget,
  show,
  view = 'columns',
}: {
  row: Row
  nested: boolean
  now: number
  noIncidentsTitle: string
  noGovernanceTitle: string
  popTarget: (kind: PopKind, protocolId: string) => PopTarget
  /** Whether the visitor keeps a column in the table; the protocol column always stays. */
  show: (key: ColumnKey) => boolean
  /** Per-feed columns, or one cell that keeps only the feeds with something to show. */
  view?: AssessmentView
}) => {
  const navigate = useNavigate()
  const { protocol, incidents } = row
  const href = `/protocol/${protocol.id}`
  const today = changedWithinDay(row, now)
  return (
    <tr className={nested ? 'version-row' : undefined} onClick={() => navigate(href)}>
      <td>
        <div className="pcell">
          {nested ? (
            <span className="vtick" aria-hidden="true" />
          ) : (
            <ProtocolAvatar id={protocol.id} name={protocol.name} />
          )}
          <span>
            <Link className="pname" to={href} onClick={(event) => event.stopPropagation()}>
              <strong>{protocol.name}</strong>
            </Link>
            {today.length > 0 ? (
              <button
                type="button"
                className="new"
                aria-label={`${today.length} changes in the last 24 hours`}
                {...popTarget('changes', protocol.id)}
              >
                NEW · {today.length}
              </button>
            ) : null}
          </span>
        </div>
      </td>
      {show('category') ? <td>{categoryLabel(protocol.category)}</td> : null}
      {show('tvl') ? (
        <td className="num">
          <span className="mono">{formatUsd(row.tvl) ?? '—'}</span>
        </td>
      ) : null}
      {show('timelock') ? (
        <td className="num">
          <TimelockCell
            governance={row.governance}
            absent={noGovernanceTitle}
            popTarget={popTarget('timelock', protocol.id)}
          />
        </td>
      ) : null}
      {show('governance') ? (
        <td>
          <GovernanceCell governance={row.governance} absent={noGovernanceTitle} />
        </td>
      ) : null}
      {show('coverage') && view !== 'columns' ? (
        <td className="assess-col">
          <AssessmentCell
            protocolId={protocol.id}
            tones={row.tones}
            briefs={row.briefs}
            view={view}
          />
        </td>
      ) : null}
      {show('coverage') && view === 'columns'
        ? feeds.map((feed) => (
            <td key={feed.id} className="feed-col">
              <FeedReadingCell
                protocolId={protocol.id}
                feed={feed}
                tone={row.tones[feed.id] ?? 'none'}
                brief={row.briefs[feed.id]}
              />
            </td>
          ))
        : null}
      {show('incidents') ? (
        <td>
          {incidents == null ? (
            <span className="muted" title={noIncidentsTitle}>
              —
            </span>
          ) : incidents.count === 0 ? (
            <span className="evt zero">0 recorded</span>
          ) : (
            <button type="button" className="hit" {...popTarget('incidents', protocol.id)}>
              <span>
                <span className="evt">{incidents.count} recorded</span>
                {incidents.latest ? (
                  <small>latest {dateInfo(incidents.latest.date).label}</small>
                ) : null}
              </span>
            </button>
          )}
        </td>
      ) : null}
    </tr>
  )
}
