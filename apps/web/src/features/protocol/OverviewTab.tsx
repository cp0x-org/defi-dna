import { Link } from 'react-router-dom'
import type { Change, Protocol, ProtocolDetail } from '@defi-dna/data'
import {
  GOVERNANCE_METRIC,
  INCIDENTS_METRIC,
  TVL_METRIC,
  VOLUME_METRIC,
  feedName,
  feeds,
} from '../../shared/lib/registry.ts'
import { runsOf, type RecordSummary } from './record.ts'
import {
  assessesLabel,
  dateInfo,
  dayAndTime,
  formatDuration,
  formatUsd,
  hostOf,
} from '../../shared/lib/view.ts'
import { CoverageRing, HeadlineValue, StatusPill } from '../../shared/ui/Coverage.tsx'
import { Linked } from '../../shared/ui/Linked.tsx'
import { ExternalLink, Info, SourceMark } from '../../shared/ui/UI.tsx'
import { TvlComponentsExtra } from './extra/MetricExtras.tsx'
import { TextExtra } from './extra/TextExtra.tsx'
import { SliceChips } from './SliceChips.tsx'

const TIMELINE_SHOWN = 8

/**
 * The summary, in the order a reader needs it: size and where to read on,
 * then what each risk feed publishes, then the run log and the protocol's
 * own figures, each stated once.
 */
export const OverviewTab = ({
  protocol,
  record,
  versions,
  summary,
  changes,
  changelogError,
  changelogLoading,
}: {
  protocol: Protocol
  record: ProtocolDetail
  versions: Protocol[]
  summary: RecordSummary
  changes: Change[]
  changelogError: string | null
  changelogLoading: boolean
}) => {
  const base = `/protocol/${protocol.id}`
  const tvl = record.metrics?.[TVL_METRIC]
  const volume = record.metrics?.[VOLUME_METRIC]
  const incidents = record.metrics?.[INCIDENTS_METRIC]
  const governance = record.metrics?.[GOVERNANCE_METRIC]
  const feedLinks = feeds.filter(
    (feed) => record.feeds[feed.id]?.status === 'ok' && record.feeds[feed.id]?.url,
  )

  // Feeds with nothing for this version stay off the summary; the count in the
  // header says how many, and the risk page lists them. A feed we failed to read
  // stays, because that is our failure and not an absence.
  const published = feeds.flatMap((feed, k) => {
    const data = record.feeds[feed.id]
    return data && (data.status === 'ok' || data.status === 'error')
      ? [{ feed, data, tone: summary.tones[k] ?? 'none' }]
      : []
  })

  return (
    <div className="stack overview">
      <div className="pair">
        <section className="card">
          <div className="card-h">
            <h2>TVL</h2>
            <span className="aside">via DefiLlama · data cut {dateInfo(tvl?.fetchedAt).label}</span>
          </div>
          <div className="card-b">
            <div className="tvl-big">
              {formatUsd(tvl?.value) ?? (record.metrics ? 'Not available' : 'Could not be loaded')}
            </div>
            <p className="tvl-note">
              {tvl?.value === null && tvl.note ? (
                <Linked text={tvl.note} />
              ) : (
                'The Ethereum-mainnet figure, as DefiLlama publishes it. A measured quantity — never combined with what a feed says.'
              )}
            </p>
            <TvlComponentsExtra components={tvl?.extra?.components} />
            <TextExtra text={tvl?.extra?.text} />
            {volume?.url && (typeof volume.value === 'number' || volume.note) ? (
              <section className="tvl-components">
                <h3>30-day volume</h3>
                <div className="tvl-big">{formatUsd(volume.value) ?? 'Not available'}</div>
                <p className="tvl-note">
                  {volume.note ? `${volume.note} ` : ''}
                  Data cut {dateInfo(volume.updatedAt ?? volume.fetchedAt).label}.
                </p>
                {volume.url ? <ExternalLink href={volume.url}>DefiLlama</ExternalLink> : null}
              </section>
            ) : null}
          </div>
        </section>
        <section className="card">
          <div className="card-h">
            <h2>Links</h2>
          </div>
          <div className="card-b links-list">
            {protocol.website ? (
              <ExternalLink className="link-row" href={protocol.website}>
                <b>Website</b>
                <span>{hostOf(protocol.website)}</span>
              </ExternalLink>
            ) : null}
            {tvl?.url ? (
              <ExternalLink className="link-row" href={tvl.url}>
                <b>DefiLlama</b>
                <span>{hostOf(tvl.url)}</span>
              </ExternalLink>
            ) : null}
            {feedLinks.map((feed) => (
              // The name opens our reading of the feed; only the host leaves the site.
              <div className="link-row" key={feed.id}>
                <Link className="link-name" to={`${base}/risk/${feed.id}`}>
                  <b>{feed.name}</b>
                </Link>
                <ExternalLink className="link-ext" href={record.feeds[feed.id]?.url}>
                  {hostOf(record.feeds[feed.id]?.url)}
                </ExternalLink>
              </div>
            ))}
          </div>
        </section>
      </div>
      <section className="card">
        <div className="card-h">
          <h2>What the risk feeds publish</h2>
          <span className="aside">
            <CoverageRing states={summary.tones} size={26} />
            <span>
              {summary.withData.length} of {feeds.length} risk feeds publish data about{' '}
              {protocol.name}
            </span>
            <Link className="text-link" to={`${base}/risk`}>
              Read each feed in full →
            </Link>
          </span>
        </div>
        <div className="card-b">
          {published.length > 0 ? (
            <div className="ftiles">
              {published.map(({ feed, data, tone }) => (
                <Link
                  key={feed.id}
                  className={`ftile st-${tone}`}
                  to={`${base}/risk/${feed.id}`}
                  // The rule behind the colour lives on the feed's page and in the
                  // registry; the tile only carries it for a reader who asks.
                  title={feed.detailStatus?.rule ?? feed.status?.rule ?? undefined}
                >
                  <span className="ft-top">
                    <SourceMark id={feed.id} />
                    <b>{feed.name}</b>
                    <StatusPill tone={tone} />
                  </span>
                  <span className="ft-head">
                    {data.status === 'error' ? (
                      'We could not read this feed'
                    ) : feed.detailStatus && data.details?.length ? (
                      <SliceChips feed={feed} details={data.details} />
                    ) : (
                      <HeadlineValue feed={feed} value={data.value} tone={tone}>
                        <q>{data.value}</q>
                      </HeadlineValue>
                    )}
                  </span>
                  <span className="ft-meta">
                    {assessesLabel(feed.assesses)}
                    {data.status === 'ok' ? ` · ${dateInfo(data.updatedAt).label}` : ''}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="muted">
              No risk feed publishes data about {protocol.name}. That is not a signal about the
              protocol.
            </p>
          )}
        </div>
      </section>

      <div className="two">
        <section className="card">
          <div className="card-h">
            <h2>Latest changes</h2>
            <span className="aside">Changed · when a value moved between our runs</span>
          </div>
          <div className="card-b tl-body">
            {changelogError ? (
              <p className="muted">The run log could not be loaded.</p>
            ) : changelogLoading ? (
              <div className="loading-track" />
            ) : changes.length === 0 ? (
              <p className="muted">No change recorded for {protocol.name} since the log began.</p>
            ) : (
              <ul className="tl">
                {runsOf(changes)
                  .slice(0, TIMELINE_SHOWN)
                  .map((run) => {
                    const newest = run.entries[0]!
                    const oldest = run.entries[run.entries.length - 1]!
                    const [day, time] = dayAndTime(newest.ts)
                    const moves = run.entries.length
                    return (
                      <li key={`${newest.ts}-${run.feedId}`}>
                        <span className="d">
                          {day}
                          <small>{time}</small>
                        </span>
                        <span className="who">
                          <SourceMark id={run.feedId} />
                        </span>
                        <div>
                          {moves === 1 ? (
                            <>
                              <div className="what">
                                <b>{feedName(run.feedId)}</b>{' '}
                                {newest.from === null
                                  ? 'published a first value'
                                  : 'changed its value'}
                              </div>
                              <div className="det">
                                {newest.from === null ? null : (
                                  <>
                                    <q>{newest.from}</q> →{' '}
                                  </>
                                )}
                                {newest.to === null ? 'no value' : <q>{newest.to}</q>}, as
                                published.
                              </div>
                            </>
                          ) : (
                            <>
                              {/* Back-to-back moves of one feed, folded: the span, the latest value, and every move on request. */}
                              <div className="what">
                                <b>{feedName(run.feedId)}</b>{' '}
                                {oldest.from === null
                                  ? `published a first value, then changed it ${moves - 1} time${moves === 2 ? '' : 's'}`
                                  : `changed its value ${moves} times`}
                              </div>
                              <div className="det">
                                {dayAndTime(oldest.ts)[0]} – {day} · latest{' '}
                                {newest.to === null ? 'no value' : <q>{newest.to}</q>}, as
                                published.
                              </div>
                              <details className="tl-runs">
                                <summary>Show the {moves} moves</summary>
                                <ul>
                                  {run.entries.map((change) => {
                                    const [moveDay, moveTime] = dayAndTime(change.ts)
                                    return (
                                      <li key={change.ts}>
                                        <span className="d">
                                          {moveDay} {moveTime}
                                        </span>
                                        <span>
                                          {change.from === null ? (
                                            'first value'
                                          ) : (
                                            <q>{change.from}</q>
                                          )}{' '}
                                          → {change.to === null ? 'no value' : <q>{change.to}</q>}
                                        </span>
                                      </li>
                                    )
                                  })}
                                </ul>
                              </details>
                            </>
                          )}
                        </div>
                        <Link className="go" to={`${base}/risk/${run.feedId}`}>
                          View feed →
                        </Link>
                      </li>
                    )
                  })}
              </ul>
            )}
          </div>
          <div className="card-f">
            <span>
              A change is logged when a feed’s published value moves between two runs. Values are
              quoted from the feed.
            </span>
            <Link className="text-link" to="/changelog">
              Full log →
            </Link>
          </div>
        </section>

        <aside className="stack">
          <section className="card">
            <div className="card-h">
              <h2>Key figures</h2>
              <span className="aside">registry · DefiLlama · on-chain</span>
            </div>
            <div className="card-b kv-body">
              <dl className="kv">
                <div>
                  <dt>
                    Governance timelock
                    <Info label="What this figure is">
                      The delay the protocol’s governance timelock enforces before a scheduled
                      decision executes, as the contract reports it on Ethereum mainnet. Empty when
                      none of the contracts we read is a timelock, or none is mapped.
                    </Info>
                  </dt>
                  <dd>
                    {formatDuration(governance?.value) ?? '—'}
                    <small>read on-chain</small>
                  </dd>
                </div>
                <div>
                  <dt>Incidents recorded</dt>
                  <dd>
                    {incidents?.value ?? '—'}
                    <small>by DefiLlama</small>
                  </dd>
                </div>
                <div>
                  <dt>Latest DefiLlama incident</dt>
                  <dd>
                    {summary.latestIncident ? dateInfo(summary.latestIncident.date).label : '—'}
                    {summary.latestIncident ? (
                      <small>{summary.latestIncident.classification}</small>
                    ) : null}
                  </dd>
                </div>
                <div>
                  <dt>TVL components</dt>
                  <dd>
                    {tvl?.extra?.components?.length ?? '—'}
                    <small>DefiLlama ids summed</small>
                  </dd>
                </div>
                <div>
                  <dt>Protocol versions tracked</dt>
                  <dd>{versions.length}</dd>
                </div>
                <div>
                  <dt>Registry id</dt>
                  <dd>{protocol.id}</dd>
                </div>
              </dl>
            </div>
            <div className="card-f">
              <span>
                {record.metrics
                  ? `Data cut ${dateInfo(tvl?.fetchedAt).label} · DefiLlama and on-chain`
                  : 'DefiLlama’s figures could not be loaded'}
              </span>
              <Link className="text-link" to={`${base}/governance`}>
                All figures →
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}
