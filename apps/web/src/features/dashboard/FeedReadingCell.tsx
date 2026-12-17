import { Link } from 'react-router-dom'
import type { Feed, FeedBrief } from '@defi-dna/data'
import { COVERAGE_LABELS, TONE_LABELS, detailToneOf, type Tone } from '../../shared/lib/status.ts'
import { SourceMark } from '../../shared/ui/UI.tsx'
import { HeadlineValue, StatusDot } from '../../shared/ui/Coverage.tsx'
import { FeedTip } from './FeedTip.tsx'

/**
 * What the hover tip quotes, in the feed's own words.
 *
 * - A feed that publishes an overall reading (`status` in its feed.json): its
 *   colour word, the headline it published and the first parts of its breakdown.
 * - A feed that grades only the parts (`detailStatus`): each part with the
 *   colour the feed gives it. It has no overall, so none is shown.
 * - A feed that states no scale, only data: the start of its own text, or its
 *   headline when it has no text. The dot stays neutral.
 *
 * Nothing here is worded by us and nothing is added up: the bundle copied these
 * strings from the feed's cell, and the protocol page has the rest.
 */
export const FeedBriefBody = ({
  feed,
  tone,
  brief,
}: {
  feed: Feed
  tone: Tone
  brief?: FeedBrief | undefined
}) => {
  if (!brief) {
    return (
      <span className={`feed-reading-tone st-${tone}`}>
        <StatusDot tone={tone} />
        {TONE_LABELS[tone]}
      </span>
    )
  }

  const parts = feed.status || feed.detailStatus ? brief.details : undefined
  if (!feed.status && !parts) {
    return <span className="feed-brief-quote">{brief.summary ?? brief.value}</span>
  }

  return (
    <span className="feed-brief">
      {feed.status ? (
        <>
          <span className={`feed-reading-tone st-${tone}`}>
            <StatusDot tone={tone} />
            {TONE_LABELS[tone]}
          </span>
          <span className="feed-brief-value">
            <HeadlineValue feed={feed} value={brief.value} tone={tone}>
              {brief.value}
            </HeadlineValue>
          </span>
        </>
      ) : null}
      {parts ? (
        <ul className="feed-brief-parts">
          {parts.map((part) => {
            const partTone = detailToneOf(feed, part.value)
            return (
              <li key={part.name}>
                <span>
                  {partTone ? <StatusDot tone={partTone} /> : null}
                  {part.name}
                </span>
                <b>{part.value}</b>
              </li>
            )
          })}
        </ul>
      ) : null}
      {brief.more ? <small>+{brief.more} more on the page</small> : null}
    </span>
  )
}

/**
 * The hover tip shared by a feed column and the combined assessment cell:
 * the feed's name, its own words, and a link to the assessment. `note` says
 * what object the feed assesses when that object is not the protocol alone.
 */
export const FeedReadingTipBody = ({
  feed,
  tone,
  brief,
  note,
  href,
  close,
}: {
  feed: Feed
  tone: Tone
  brief?: FeedBrief | undefined
  note?: string | undefined
  href: string
  close: () => void
}) => (
  <>
    <strong className="assess-tip-name">
      <SourceMark id={feed.id} />
      {feed.name}
    </strong>
    <FeedBriefBody feed={feed} tone={tone} brief={brief} />
    {note ? <small className="feed-partial">{note}</small> : null}
    <Link className="feed-reading-link" to={href} onClick={close}>
      {tone === 'none' || tone === 'error' ? 'View feed details' : 'View assessment'}
    </Link>
  </>
)

/**
 * One feed’s coloured reading on a version row. Hover quotes why the dot has
 * its colour, as the feed itself published it; a click opens its section on the
 * protocol page, where the whole assessment is.
 */
export const FeedReadingCell = ({
  protocolId,
  feed,
  tone,
  brief,
}: {
  protocolId: string
  feed: Feed
  tone: Tone
  brief?: FeedBrief | undefined
}) => {
  const href = `/protocol/${protocolId}/risk/${feed.id}`
  const partial = feed.assesses === 'vault' && tone !== 'none' && tone !== 'error'
  const label = `${feed.name}: ${partial ? `${COVERAGE_LABELS.partial} · ` : ''}${TONE_LABELS[tone]}`

  return (
    <FeedTip
      label={label}
      to={href}
      triggerClassName="feed-reading-trigger"
      tip={(close) => (
        <FeedReadingTipBody
          feed={feed}
          tone={tone}
          brief={brief}
          href={href}
          close={close}
          note={partial ? `${feed.name} rates individual vaults, not the protocol.` : undefined}
        />
      )}
    >
      <StatusDot tone={tone} partial={partial} />
    </FeedTip>
  )
}
