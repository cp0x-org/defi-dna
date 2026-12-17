import type { ReactNode } from 'react'
import type { FeedBrief } from '@defi-dna/data'
import type { AssessmentView } from '../../shared/lib/prefs.ts'
import { feeds } from '../../shared/lib/registry.ts'
import { TONE_LABELS, type Tone } from '../../shared/lib/status.ts'
import { assessesLabel } from '../../shared/lib/view.ts'
import { assessmentItems, scopeChip, type AssessmentItem } from './assessments.ts'
import { FeedReadingTipBody } from './FeedReadingCell.tsx'
import { FeedTip } from './FeedTip.tsx'

/** A combined layout. Per-feed columns stay on `columns`. */
export type CombinedView = Exclude<AssessmentView, 'columns'>

const RING = 36

const chipLabel = (item: AssessmentItem): string => {
  const scope = scopeChip(item.feed)
  return `${item.feed.name}: ${scope ? `${scope} · ` : ''}${TONE_LABELS[item.tone]}`
}

/** What the feed assesses, when that object is not the protocol alone. */
const scopeNote = (item: AssessmentItem): string | undefined =>
  item.feed.assesses !== 'protocol' && item.tone !== 'error' && item.tone !== 'none'
    ? `${item.feed.name} assesses ${assessesLabel(item.feed.assesses)}.`
    : undefined

const ReadingTip = ({
  protocolId,
  item,
  triggerClassName,
  children,
  placement = 'below',
  allowFlip = true,
}: {
  protocolId: string
  item: AssessmentItem
  triggerClassName: string
  children: ReactNode
  placement?: 'above' | 'below'
  /** A ring tip stays under the diagram, so the arcs stay reachable. */
  allowFlip?: boolean
}) => {
  const href = `/protocol/${protocolId}/risk/${item.feed.id}`
  return (
    <FeedTip
      label={chipLabel(item)}
      to={href}
      triggerClassName={triggerClassName}
      placement={placement}
      allowFlip={allowFlip}
      tip={(close) => (
        <FeedReadingTipBody
          feed={item.feed}
          tone={item.tone}
          brief={item.brief}
          note={scopeNote(item)}
          href={href}
          close={close}
        />
      )}
    >
      {children}
    </FeedTip>
  )
}

/** One column per feed. Same height: colour is the reading, not a size. An empty column is a feed with nothing. */
const Bars = ({ protocolId, items }: { protocolId: string; items: readonly AssessmentItem[] }) => (
  <span className="assess-bars">
    {items.map((item) => (
      <ReadingTip
        key={item.feed.id}
        protocolId={protocolId}
        item={item}
        triggerClassName="assess-bar-trigger"
      >
        <i className={`assess-bar st-${item.tone}`} />
      </ReadingTip>
    ))}
  </span>
)

const ringPoint = (angle: number, radius: number) => {
  const centre = RING / 2
  return `${(centre + radius * Math.cos(angle)).toFixed(2)} ${(centre + radius * Math.sin(angle)).toFixed(2)}`
}

/** One arc, clockwise from 12 o'clock. Equal length: a feed counts once. */
const ringPath = (index: number, count: number): string => {
  const radius = RING / 2 - 3
  const gap = count > 1 ? 0.16 : 0
  const from = -Math.PI / 2 + (index * 2 * Math.PI) / count + gap / 2
  const to = -Math.PI / 2 + ((index + 1) * 2 * Math.PI) / count - gap / 2
  return `M${ringPoint(from, radius)} A${radius} ${radius} 0 0 1 ${ringPoint(to, radius)}`
}

/** The slice that owns hover, out to the edge. Slices meet and do not overlap. */
const ringSector = (index: number, count: number): string => {
  const centre = RING / 2
  const outer = RING / 2 - 0.5
  const from = -Math.PI / 2 + (index * 2 * Math.PI) / count
  const to = -Math.PI / 2 + ((index + 1) * 2 * Math.PI) / count
  const large = to - from > Math.PI ? 1 : 0
  return `M${centre} ${centre} L${ringPoint(from, outer)} A${outer} ${outer} 0 ${large} 1 ${ringPoint(to, outer)} Z`
}

const Ring = ({ protocolId, items }: { protocolId: string; items: readonly AssessmentItem[] }) => {
  const centre = RING / 2
  const radius = RING / 2 - 3
  return (
    <span className="assess-ring">
      {items.map((item, index) => (
        <ReadingTip
          key={item.feed.id}
          protocolId={protocolId}
          item={item}
          triggerClassName="assess-ring-trigger"
          allowFlip={false}
        >
          <svg className="ring" width={RING} height={RING} viewBox={`0 0 ${RING} ${RING}`}>
            {items.length === 1 ? (
              <>
                <circle className={`st-${item.tone}`} cx={centre} cy={centre} r={radius} />
                <circle className="assess-ring-hit" cx={centre} cy={centre} r={RING / 2 - 0.5} />
              </>
            ) : (
              <>
                <path className={`st-${item.tone}`} d={ringPath(index, items.length)} />
                <path className="assess-ring-hit" d={ringSector(index, items.length)} />
              </>
            )}
          </svg>
        </ReadingTip>
      ))}
    </span>
  )
}

/**
 * Every feed for one version, as colour only. A feed with nothing is an empty
 * mark. The feed's name stays on hover.
 */
export const AssessmentCell = ({
  protocolId,
  tones,
  briefs,
  view,
}: {
  protocolId: string
  tones: Record<string, Tone | undefined>
  briefs: Record<string, FeedBrief | undefined>
  view: CombinedView
}) => {
  const shown = assessmentItems(feeds, tones, briefs)

  return (
    <div className="assess-line">
      {view === 'ring' ? (
        <Ring protocolId={protocolId} items={shown} />
      ) : (
        <Bars protocolId={protocolId} items={shown} />
      )}
    </div>
  )
}
