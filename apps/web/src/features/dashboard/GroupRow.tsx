import type { AssessmentView, ColumnKey } from '../../shared/lib/prefs.ts'
import { feeds } from '../../shared/lib/registry.ts'
import type { Group } from './rows.ts'
import { categoryLabel, formatUsd } from '../../shared/lib/view.ts'
import { ProtocolAvatar } from '../../shared/ui/UI.tsx'

/**
 * A protocol with more than one tracked version. Only the name, category and
 * summed TVL belong on this row; version-level facts stay on the nested rows.
 */
export const GroupRow = ({
  group,
  show,
  view = 'columns',
}: {
  group: Group
  /** Whether the visitor keeps a column in the table; the protocol column always stays. */
  show: (key: ColumnKey) => boolean
  /** Combined layouts take one cell, so the group row keeps one blank under them. */
  view?: AssessmentView
}) => {
  const categories = [...new Set(group.rows.map((row) => row.protocol.category))]
  return (
    <tr className="group-row">
      <td>
        <div className="pcell">
          <ProtocolAvatar id={group.key} name={group.name} />
          <span>
            <strong>{group.name}</strong>
            <small>{group.rows.length} versions</small>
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
      {show('timelock') ? <td /> : null}
      {show('governance') ? <td /> : null}
      {show('coverage') && view !== 'columns' ? <td className="assess-col" /> : null}
      {show('coverage') && view === 'columns'
        ? feeds.map((feed) => <td key={feed.id} className="feed-col" />)
        : null}
      {show('incidents') ? <td /> : null}
    </tr>
  )
}
