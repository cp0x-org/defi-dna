import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import type { Feed, FeedData, IndexBundle, Protocol, ProtocolDetail } from '@defi-dna/data'
import { feedById, feeds } from '../../shared/lib/registry.ts'
import { scopeLabel, type RecordSummary } from './record.ts'
import { coverageCount } from '../dashboard/rows.ts'
import {
  TONE_LABELS,
  coverageOf,
  detailToneOf,
  ruleWord,
  toneOf,
  type Tone,
} from '../../shared/lib/status.ts'
import { ageLabel, dateInfo, hostOf, timeLabel } from '../../shared/lib/view.ts'
import { HeadlineValue, StatusPill } from '../../shared/ui/Coverage.tsx'
import { FeedBlocks } from './blocks/FeedBlocks.tsx'
import { SliceChips } from './SliceChips.tsx'
import { Block, DataAgeHelp, ExternalLink, SourceMark } from '../../shared/ui/UI.tsx'

/** Sidebar groups: feeds with a reading of their own first, then data without one, then gaps. */
const GROUPS: [Tone[], string][] = [
  [['neg', 'neu', 'pos'], 'Assigned rating'],
  [['inf'], 'No assigned rating'],
  [['none'], TONE_LABELS.none],
  [['error'], 'Collection error'],
]

/**
 * Everything one feed published about one protocol, as blocks in the order of
 * the stored record. The shell — header, scope line, attribution — is ours; the
 * blocks are the feed's, and nothing in them is reworded, summarised or scored.
 */
export const FeedSource = ({
  feed,
  data,
  protocol,
  lastRead,
  covered,
}: {
  feed: Feed
  data?: FeedData
  protocol: Protocol
  /** When our pipeline last read this feed without a failure. */
  lastRead?: string
  /** How many protocol versions this feed has data for, when the index is loaded. */
  covered?: string
}) => {
  const status = data?.status ?? 'none'
  const tone = toneOf(feed, data)
  const word = ruleWord(feed, data?.value)
  const details = data?.details ?? []
  const assessed = dateInfo(data?.updatedAt)
  const source = data?.url ?? feed.homepage

  const head = (
    <div className="src-h">
      <SourceMark id={feed.id} large />
      <div>
        <div className="src-title">
          <h2>{feed.name}</h2>
          <StatusPill tone={tone} dot />
          {coverageOf(feed, data) === 'partial' ? (
            <span
              className="pill cov-partial"
              title={`Rates individual vaults of ${protocol.name}, not the protocol.`}
            >
              Partial
            </span>
          ) : null}
        </div>
        <div className="src-meta">
          <span>{feed.topic}</span>
          {status === 'ok' ? (
            <span className="src-date">
              {assessed.age === null ? (
                'Assessment date unavailable'
              ) : (
                <>
                  Assessed <b className={assessed.older ? 'older' : undefined}>{assessed.label}</b>
                </>
              )}
              <DataAgeHelp />
            </span>
          ) : null}
          {status === 'ok' && lastRead ? <span>Last read {ageLabel(lastRead)} ago</span> : null}
          <span>
            Scope: <b>{scopeLabel[feed.assesses]}</b>
          </span>
        </div>
      </div>
      <div className="src-actions">
        {feed.methodologyUrl ? (
          <ExternalLink className="linkbtn" href={feed.methodologyUrl}>
            Methodology
          </ExternalLink>
        ) : null}
        <ExternalLink className="linkbtn primary" href={source}>
          {data?.url ? 'Open original source' : 'Feed website'}
        </ExternalLink>
      </div>
    </div>
  )

  if (status !== 'ok' || !data) {
    const failed = status === 'error'
    return (
      <>
        {head}
        <div className="empty-src">
          <h3>
            {failed
              ? `We could not read ${feed.name} for ${protocol.name}.`
              : `No current ${feed.name} data for ${protocol.name}.`}
          </h3>
          {failed ? (
            <div className="es-note">
              <span>
                <b>This is our failure.</b> It says nothing about coverage, and nothing about the
                protocol. The previous value, if any, is kept until a read succeeds.
              </span>
            </div>
          ) : null}
          <dl className="facts one">
            <div>
              <dt>Last successful read</dt>
              <dd>{timeLabel(lastRead) ?? 'Not known'}</dd>
            </div>
            <div>
              <dt>Protocols this risk feed covers</dt>
              <dd>{covered ?? '—'}</dd>
            </div>
            {data?.note ? (
              <div>
                <dt>{failed ? 'What went wrong' : 'Why this is empty'}</dt>
                <dd>{data.note}</dd>
              </div>
            ) : null}
          </dl>
          <div className="actions">
            <ExternalLink className="linkbtn" href={feed.homepage}>
              Open {feed.name}
            </ExternalLink>
            <Link className="linkbtn" to="/sources#contribute">
              Suggest a mapping
            </Link>
          </div>
        </div>
      </>
    )
  }

  return (
    <>
      {head}
      <div className="mapping">
        {feed.status && tone !== 'inf' ? (
          <span>{feed.status.shortRule ?? feed.status.rule}</span>
        ) : (
          <span>
            No status colour:{' '}
            {feed.detailStatus && !feed.status
              ? `${feed.name} gives no single rating, so the rating is shown as neutral.`
              : `No overall colour applies to this ${feed.name} value.`}
          </span>
        )}
      </div>
      <div className="blocks">
        {data.value ? (
          <Block>
            <div className="b-score">
              <div className="b-title">Headline value</div>
              {feed.detailStatus && details.length > 0 ? (
                <div className="b-slices">
                  <SliceChips feed={feed} details={details} />
                </div>
              ) : null}
              <div className="b-score-row">
                <span className={feed.detailStatus && details.length > 0 ? 'v small' : 'v'}>
                  <HeadlineValue feed={feed} value={data.value} tone={tone}>
                    {data.value}
                  </HeadlineValue>
                </span>
                {feed.status?.display && word ? <span className="scale">{word}</span> : null}
              </div>
            </div>
          </Block>
        ) : null}
        {data.note ? (
          <Block>
            <div className="b-warn">
              <b>Note:</b> {data.note}
            </div>
          </Block>
        ) : null}
        {data.summary ? (
          <Block>
            <h4 className="b-title">In {feed.name}’s words</h4>
            <p className="b-text quote">{data.summary}</p>
          </Block>
        ) : null}
        {details.length > 0 ? (
          <Block>
            <h4 className="b-title">{feed.name}’s breakdown</h4>
            {feed.detailStatus ? (
              <p className="b-note">
                Chip colours: {feed.detailStatus.shortRule ?? feed.detailStatus.rule}
              </p>
            ) : null}
            <dl className="b-dims">
              {details.map((detail) => {
                const detailTone = detailToneOf(feed, detail.value)
                return (
                  <div key={detail.name}>
                    <dt>
                      {detailTone ? (
                        <span
                          className={`pill st-${detailTone}`}
                          title={`${TONE_LABELS[detailTone]} on ${feed.name}’s own scale`}
                        >
                          {detail.name}
                        </span>
                      ) : (
                        detail.name
                      )}
                    </dt>
                    <dd>
                      <span className="pill plain">{detail.value}</span>
                      {detail.description ? <p>{detail.description}</p> : null}
                    </dd>
                  </div>
                )
              })}
            </dl>
          </Block>
        ) : null}
        <FeedBlocks blocks={data.blocks} feedName={feed.name} />
        <Block>
          <ExternalLink className="b-link" href={source}>
            <b>{data.url ? 'Open the original assessment' : `${feed.name} website`}</b>
            <span>{hostOf(source)}</span>
          </ExternalLink>
        </Block>
      </div>
    </>
  )
}

/**
 * The sidebar and the reading panel. One feed is always open in full — the
 * one in the URL, else the first with data — so the panel never repeats the
 * sidebar as a table.
 */
export const RiskIntelligence = ({
  protocol,
  record,
  summary,
  index,
  feedId,
}: {
  protocol: Protocol
  record: ProtocolDetail
  summary: RecordSummary
  index: IndexBundle | null
  feedId: string
}) => {
  const base = `/protocol/${protocol.id}/risk`
  const toneFor = (feed: Feed): Tone => summary.tones[feeds.indexOf(feed)] ?? 'none'
  const selected = feedById(feedId) ?? summary.withData[0] ?? feeds[0]
  const sidebar = useRef<HTMLElement>(null)

  useEffect(() => {
    const panel = sidebar.current
    if (!panel) return

    // The feed groups and the legend can change height without a window resize.
    const update = () => {
      const top = parseFloat(getComputedStyle(panel).top)
      const fits =
        top + panel.getBoundingClientRect().height <= document.documentElement.clientHeight
      panel.classList.toggle('fits', fits)
    }
    const observer = new ResizeObserver(update)
    observer.observe(panel, { box: 'border-box' })
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [])

  const item = (feed: Feed) => {
    const tone = toneFor(feed)
    const lastRead = index?.sources?.[feed.id]?.lastOkAt
    return (
      <Link
        key={feed.id}
        className={`rs-item${selected?.id === feed.id ? ' on' : ''}`}
        to={`${base}/${feed.id}`}
        aria-current={selected?.id === feed.id ? 'page' : undefined}
      >
        <SourceMark id={feed.id} />
        <span>
          <b>{feed.name}</b>
          <small>{feed.topic}</small>
        </span>
        <span className={`rs-st st-${tone}`}>
          {TONE_LABELS[tone]}
          <small>
            {record.feeds[feed.id]?.status === 'ok'
              ? dateInfo(record.feeds[feed.id]?.updatedAt).label
              : lastRead
                ? `read ${ageLabel(lastRead)} ago`
                : ''}
          </small>
        </span>
      </Link>
    )
  }

  return (
    <div className="risk">
      <aside className="card rside" aria-label="Risk feeds" ref={sidebar}>
        {GROUPS.map(([tones, label]) => {
          const members = feeds.filter((feed) => tones.includes(toneFor(feed)))
          return members.length > 0 ? (
            <div key={label}>
              <div className="rs-group">
                <span>{label}</span>
                <span className="mono">{members.length}</span>
              </div>
              {members.map(item)}
            </div>
          ) : null
        })}
        <div className="rs-foot">
          <p>Positive, Neutral and Negative follow the rule shown with each feed.</p>
          <p>Data available means no overall colour applies to this value.</p>
          <p>No data is different from a collection error.</p>
        </div>
      </aside>

      <section className="card" aria-live="polite">
        {selected ? (
          <FeedSource
            feed={selected}
            data={record.feeds[selected.id]}
            protocol={protocol}
            lastRead={index?.sources?.[selected.id]?.lastOkAt}
            covered={
              index
                ? `${coverageCount(index.rows, selected.id)} of ${index.rows.length}`
                : undefined
            }
          />
        ) : null}
      </section>
    </div>
  )
}
