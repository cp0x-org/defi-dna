import { Link } from 'react-router-dom'
import type { Feed } from '@defi-dna/data'
import { TONE_LABELS, type Tone } from '../../shared/lib/status.ts'
import { StatusDot } from '../../shared/ui/Coverage.tsx'
import { FeedTip } from './FeedTip.tsx'

/**
 * One feed’s coloured reading on a version row. Hover shows that feed’s own
 * characterization; a click opens its section on the protocol page — never a
 * summary of the feed’s prose (values stay there).
 */
export const FeedReadingCell = ({
  protocolId,
  feed,
  tone,
}: {
  protocolId: string
  feed: Feed
  tone: Tone
}) => {
  const href = `/protocol/${protocolId}/risk/${feed.id}`
  const label = `${feed.name}: ${TONE_LABELS[tone]}`

  return (
    <FeedTip
      label={label}
      to={href}
      triggerClassName="feed-reading-trigger"
      tip={(close) => (
        <>
          <strong>{feed.name}</strong>
          <span className={`feed-reading-tone st-${tone}`}>
            <StatusDot tone={tone} />
            {TONE_LABELS[tone]}
          </span>
          <Link className="feed-reading-link" to={href} onClick={close}>
            Details →
          </Link>
        </>
      )}
    >
      <StatusDot tone={tone} />
    </FeedTip>
  )
}
