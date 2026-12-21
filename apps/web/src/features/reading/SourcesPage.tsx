import { Link } from 'react-router-dom'
import type { IndexBundle } from '@defi-dna/data'
import { EMPTY_QUERY, writeQuery } from '../dashboard/matrix.ts'
import { feeds, metrics } from '../../shared/lib/registry.ts'
import { coverageCount } from '../dashboard/rows.ts'
import { assessesLabel, dateInfo } from '../../shared/lib/view.ts'
import { IconChevron } from '../../shared/ui/Icons.tsx'
import { ExternalLink, SourceMark } from '../../shared/ui/UI.tsx'

const REPO = 'https://github.com/cp0x-org/defi-dna'

/** Coverage counts need the dataset; everything else here is hand-maintained. */
export const SourcesPage = ({ index }: { index: IndexBundle | null }) => (
  <>
    <section className="page page-head">
      <div>
        <h1>Risk feeds</h1>
        <p>
          Each feed uses its own methodology and rating scale. Assessments are not combined into a
          single score. Coverage reflects the data collected by DeFi DNA.
        </p>
      </div>
    </section>

    <div className="directory-grid">
      {feeds.map((feed) => {
        const covered = index ? coverageCount(index.rows, feed.id) : null
        const status = index?.sources?.[feed.id]
        return (
          <article className="directory-card" key={feed.id} id={`feed-${feed.id}`} tabIndex={-1}>
            <div className="directory-heading">
              <SourceMark id={feed.id} />
              <span className="outline-badge">
                {index
                  ? `${covered} / ${index.rows.length} protocol versions`
                  : '— protocol versions'}
              </span>
            </div>
            <h2>{feed.name}</h2>
            <span className="source-topic">{feed.topic}</span>
            <p>{feed.shortFocus ?? feed.focus}</p>
            <dl className="directory-meta">
              <div>
                <dt>Assessment scope</dt>
                <dd>{assessesLabel(feed.assesses)}</dd>
              </div>
              {feed.assesses === 'vault' ? (
                <div>
                  <dt>How values are shown</dt>
                  <dd>
                    DeFi DNA counts the vaults this feed rates and shows up to 100 ratings. See the
                    source for the rest.
                  </dd>
                </div>
              ) : null}
              <div>
                <dt>Last successful collection</dt>
                <dd>
                  {!index
                    ? 'Not loaded'
                    : status?.lastOkAt
                      ? dateInfo(status.lastOkAt).label
                      : 'Never'}
                  {status?.note ? <small className="muted"> · {status.note}</small> : null}
                </dd>
              </div>
            </dl>
            <details className="directory-details">
              <summary>
                Methodology and scale
                <IconChevron />
              </summary>
              <p>{feed.focus}</p>
              <p>
                {feed.status
                  ? `Colour: ${feed.status.rule}`
                  : `No colour: ${feed.name}’s scale gives no reading of its values, so they are shown as neutral data.`}
                {feed.detailStatus ? ` Chip colours: ${feed.detailStatus.rule}` : ''}
                {feed.status?.bands ? '' : ' We set no threshold of our own.'}
              </p>
              <p className="small muted">
                Coverage describes our collection, not the feed’s whole catalogue.
              </p>
              <ExternalLink href={feed.methodologyUrl ?? feed.homepage}>
                {feed.methodologyUrl ? 'Methodology' : 'Feed documentation'}
              </ExternalLink>
            </details>
            <div className="directory-actions">
              <Link
                className="text-link"
                to={`/?${writeQuery({ ...EMPTY_QUERY, has: [feed.id] }).toString()}`}
              >
                View covered protocols
              </Link>
              <ExternalLink href={feed.homepage}>Website</ExternalLink>
              {feed.links?.map((link) => (
                <ExternalLink key={link.url} href={link.url} title={link.title} />
              ))}
            </div>
          </article>
        )
      })}
    </div>

    <section className="reading-section">
      <h2 className="section-heading">Additional data sources</h2>
      <div className="table-card">
        <div className="matrix-scroll">
          <table className="registry-table">
            <thead>
              <tr>
                <th scope="col">Measurement</th>
                <th scope="col">Source</th>
              </tr>
            </thead>
            <tbody>
              {metrics.map((metric) => (
                <tr key={metric.id}>
                  <td>{metric.name}</td>
                  <td>
                    <ExternalLink href={metric.homepage}>
                      {metric.homepage.replace(/^https?:\/\//, '')}
                    </ExternalLink>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section id="contribute" className="contribute-panel" tabIndex={-1}>
      <div>
        <h2 id="corrections" tabIndex={-1}>
          Suggest a correction
        </h2>
        <p>
          Everything on this site comes from plain JSON in a public AGPL-3.0 repository, and every
          refresh is committed — so the history of a value survives a feed editing its own page. A
          risk feed we should add, an outdated value, a missing mapping: open an issue or a pull
          request.
        </p>
      </div>
      <ExternalLink className="button secondary" href={REPO}>
        Contribute on GitHub
      </ExternalLink>
      <details className="contribute-details">
        <summary>
          For data contributors
          <IconChevron />
        </summary>
        <p>
          Protocols live in <code>registry/protocols.json</code>. A feed describes itself in{' '}
          <code>adapters/feeds/&lt;feed&gt;/feed.json</code> and maps our protocol ids to its own in{' '}
          <code>mapping.json</code> — one id per line, nothing else. A protocol a feed does not
          cover is simply absent from that mapping.
        </p>
      </details>
    </section>
  </>
)
