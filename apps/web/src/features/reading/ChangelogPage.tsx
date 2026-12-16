import { Link } from 'react-router-dom'
import { feedName } from '../../shared/lib/registry.ts'
import { useChangelog } from '../../data/useData.ts'
import { dateInfo } from '../../shared/lib/view.ts'
import { LoadState } from '../../shared/ui/LoadState.tsx'
import { ExternalLink, Info, SourceMark } from '../../shared/ui/UI.tsx'

const MAX_SHOWN = 300

/** Append-only log of what moved between runs. We add nothing to it. */
export const ChangelogPage = () => {
  const { data, error, retry } = useChangelog()
  const events = data ?? []

  return (
    <>
      <section className="page page-head">
        <h1>What changed</h1>
      </section>

      <div className="section-heading">
        <p>
          {data
            ? `Latest ${Math.min(events.length, MAX_SHOWN)} of ${events.length.toLocaleString('en-US')} changes`
            : 'Latest changes'}
          <Info label="Where this comes from">
            We compare consecutive data updates and publish the changes on GitHub.
          </Info>
        </p>
      </div>

      {/* A log we could not read is not an empty log. */}
      {!data ? (
        <LoadState error={error} onRetry={retry} failed="The change log could not be loaded">
          Nothing is listed until it is. An empty list here means no data, not &ldquo;nothing
          changed&rdquo;.
        </LoadState>
      ) : events.length === 0 ? (
        <div className="empty-state">
          <h3>Nothing recorded yet</h3>
          <p>The log fills up from the second pipeline run onward.</p>
          <Link className="button primary" to="/">
            Back to the protocols
          </Link>
        </div>
      ) : (
        <div className="change-list">
          {events.slice(0, MAX_SHOWN).map((event, index) => (
            <div
              className="change-row"
              key={`${event.ts}-${event.protocolId}-${event.feedId}-${index}`}
            >
              <span className="change-when">{dateInfo(event.ts).label}</span>
              <span className="change-subject">
                <SourceMark id={event.feedId} />
                <span>
                  {feedName(event.feedId)}
                  <small>{event.from === null ? 'first assessment' : 'rating changed'}</small>
                </span>
              </span>
              <span className="change-body">
                <Link to={`/protocol/${event.protocolId}`} className="text-link">
                  {event.protocolName}
                </Link>
                {event.from !== null && (
                  <>
                    <span className="change-from">
                      {event.from.replaceAll('fullyTransparent', 'fully transparent')}
                    </span>
                    <span className="change-arrow">→</span>
                  </>
                )}
                <span className="change-to">
                  {event.to?.replaceAll('fullyTransparent', 'fully transparent') ?? '—'}
                </span>
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="page-end-note">
        <ExternalLink href="https://github.com/cp0x-org/defi-dna-data/commits/main">
          View data history on GitHub
        </ExternalLink>
      </div>
    </>
  )
}
