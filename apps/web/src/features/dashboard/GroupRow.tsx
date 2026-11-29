import type { ColumnKey } from '../../shared/lib/prefs.ts'
import { feeds } from '../../shared/lib/registry.ts'
import { TONE_LABELS } from '../../shared/lib/status.ts'
import { groupTone, type Group } from './rows.ts'
import { categoryLabel, formatUsd } from '../../shared/lib/view.ts'
import { StatusDot } from '../../shared/ui/Coverage.tsx'
import { ProtocolAvatar } from '../../shared/ui/UI.tsx'
import { GovernanceCell, TimelockCell } from './GovernanceCells.tsx'
import type { PopKind, PopTarget } from './usePopover.ts'

/** The group row repeats a governance reading only when every version shares it. */
const NO_GOVERNANCE = 'Differs by version, or not read'

/** A protocol with more than one tracked version. Its figures add those versions up. */
export const GroupRow = ({
  group,
  noIncidentsTitle,
  popTarget,
  show,
}: {
  group: Group
  noIncidentsTitle: string
  popTarget: (kind: PopKind, protocolId: string) => PopTarget
  /** Whether the visitor keeps a column in the table; the protocol column always stays. */
  show: (key: ColumnKey) => boolean
}) => {
  const categories = [...new Set(group.rows.map((row) => row.protocol.category))]
  // The shared reading is every version's; the card reads it from the first.
  const first = group.rows[0]?.protocol.id
  return (
    <tr className="group-row">
      <td>
        <div className="pcell">
          <ProtocolAvatar id={group.key} name={group.name} />
          <span>
            <strong>{group.name}</strong>
            <small>{group.rows.length} protocol versions tracked</small>
          </span>
        </div>
      </td>
      {show('category') ? (
        <td>{categories.length === 1 ? categoryLabel(categories[0] ?? '') : 'Mixed'}</td>
      ) : null}
      {show('tvl') ? (
        <td className="num">
          <span className="mono">{formatUsd(group.tvl) ?? '—'}</span>
          <small>sum of versions</small>
        </td>
      ) : null}
      {show('timelock') ? (
        <td className="num">
          <TimelockCell
            governance={group.governance}
            absent={NO_GOVERNANCE}
            popTarget={first ? popTarget('timelock', first) : undefined}
          />
        </td>
      ) : null}
      {show('governance') ? (
        <td>
          <GovernanceCell governance={group.governance} absent={NO_GOVERNANCE} />
        </td>
      ) : null}
      {show('coverage')
        ? feeds.map((feed) => {
            const tone = groupTone(group, feed.id)
            return (
              <td key={feed.id} className="feed-col">
                <span
                  className="feed-group-dot"
                  title={`${feed.name}: ${TONE_LABELS[tone]} (across versions)`}
                >
                  <StatusDot tone={tone} />
                </span>
              </td>
            )
          })
        : null}
      {show('incidents') ? (
        <td>
          {group.incidents == null ? (
            <span className="muted" title={noIncidentsTitle}>
              —
            </span>
          ) : (
            <span className={`evt${group.incidents ? '' : ' zero'}`}>
              {group.incidents} recorded
              <small>across versions</small>
            </span>
          )}
        </td>
      ) : null}
      <td />
    </tr>
  )
}
