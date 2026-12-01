import { useState, type KeyboardEvent } from 'react'
import type { Metric, MetricData, ProtocolDetail, SourceStatus } from '@defi-dna/data'
import { incidentSources, providerName } from '../../shared/lib/registry.ts'
import { timeLabel } from '../../shared/lib/view.ts'
import { ExternalLink } from '../../shared/ui/UI.tsx'
import { IncidentsExtra } from './extra/MetricExtras.tsx'
import { TextExtra } from './extra/TextExtra.tsx'

/** The latest refresh tried this source and did not read it cleanly: what is shown is an older copy. */
const staleRead = (status?: SourceStatus): boolean =>
  Boolean(status?.lastRunAt && status.lastRunAt !== status.lastOkAt)

/** What one source holds for this version, in words, when it is not a list. */
function emptyState(name: string, data: MetricData | undefined, loaded: boolean): string | null {
  if (!loaded) {
    return 'The incident lists could not be loaded. This is our failure, not an empty list.'
  }
  if (!data) return `${name}’s incident list was not collected for this version.`
  if (Array.isArray(data.extra?.incidents)) return null
  if (data.note) return `${name}’s incident list could not be read for this version: ${data.note}`
  return `No ${name} entry is mapped to this version, so nothing it lists is shown here. That is a gap in coverage, not a statement about the protocol.`
}

/**
 * One source's incident list. Its count, figures, link, attribution and dates
 * are its own; nothing here is taken from, or added to, another source.
 */
const SourcePanel = ({
  metric,
  data,
  status,
  loaded,
}: {
  metric: Metric
  data?: MetricData
  status?: SourceStatus
  loaded: boolean
}) => {
  const name = providerName(metric)
  const empty = emptyState(name, data, loaded)
  return (
    <div
      role="tabpanel"
      id={`incidents-${metric.id}`}
      aria-labelledby={`incidents-tab-${metric.id}`}
      tabIndex={0}
      className="inc-panel"
    >
      {/* A dated release shows its own publication date beside ours, so the two are never confused. */}
      <dl className={data?.updatedAt ? 'facts inc-facts' : 'facts three inc-facts'}>
        <div>
          <dt>Incidents {name} lists</dt>
          <dd>{data?.value ?? '—'}</dd>
        </div>
        {data?.updatedAt ? (
          <div>
            <dt>Published by {name}</dt>
            <dd>{data.updatedAt}</dd>
          </div>
        ) : null}
        <div>
          <dt>Collected by defidna</dt>
          <dd>{timeLabel(data?.fetchedAt) ?? '—'}</dd>
        </div>
        <div>
          <dt>Last read cleanly</dt>
          <dd>{timeLabel(status?.lastOkAt) ?? 'Not known'}</dd>
        </div>
      </dl>
      {loaded && staleRead(status) ? (
        <p className="inc-stale" role="status">
          The latest refresh could not read {name}
          {status?.note ? ` (${status.note})` : ''}. What is shown is the copy collected{' '}
          {timeLabel(data?.fetchedAt) ?? 'earlier'}.
        </p>
      ) : null}
      {empty ? (
        <p className="muted">{empty}</p>
      ) : (
        <>
          <IncidentsExtra incidents={data?.extra?.incidents ?? []} sourceName={name} />
          <TextExtra text={data?.extra?.text} />
        </>
      )}
      <p className="inc-scope">
        {/* The source's own note says how its entries reach this version; ours claims nothing about it. */}
        {data?.note && !empty ? data.note : 'defidna does not verify, classify or score incidents.'}{' '}
        {metric.attribution ?? `Incident list from ${name}.`}{' '}
        {metric.licenseUrl ? <ExternalLink href={metric.licenseUrl}>Licence</ExternalLink> : null}
      </p>
    </div>
  )
}

/**
 * Security incidents, one source at a time.
 *
 * Each incident source keeps its own tab, count and table. The same event
 * listed by two sources stays two records with their own figures: merging
 * them, or adding their counts, would be a reconciled figure (CHARTER §1).
 */
export const IncidentSources = ({
  record,
  sources,
  metrics = incidentSources,
}: {
  record: ProtocolDetail
  /** When our pipeline last read each source; absent while the index is not loaded. */
  sources?: Record<string, SourceStatus>
  metrics?: Metric[]
}) => {
  const [selected, setSelected] = useState(metrics[0]?.id)
  const metric = metrics.find((candidate) => candidate.id === selected) ?? metrics[0]
  if (!metric) return <p className="muted">No incident source is connected.</p>
  const loaded = record.metrics !== null
  const data = record.metrics?.[metric.id]

  // The tab pattern: one tab in the Tab order, arrows and Home/End move between them.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const at = metrics.findIndex((candidate) => candidate.id === metric.id)
    const next = {
      ArrowRight: at + 1,
      ArrowLeft: at - 1,
      Home: 0,
      End: metrics.length - 1,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    const target = metrics[(next + metrics.length) % metrics.length]
    if (!target) return
    setSelected(target.id)
    document.getElementById(`incidents-tab-${target.id}`)?.focus()
  }

  return (
    <>
      <div
        className="seg sm inc-tabs"
        role="tablist"
        aria-label="Incident source"
        onKeyDown={onKeyDown}
      >
        {metrics.map((candidate) => {
          const on = candidate.id === metric.id
          const count = record.metrics?.[candidate.id]?.value
          return (
            <button
              key={candidate.id}
              type="button"
              role="tab"
              id={`incidents-tab-${candidate.id}`}
              aria-selected={on}
              aria-controls={`incidents-${candidate.id}`}
              tabIndex={on ? 0 : -1}
              className={on ? 'on' : undefined}
              onClick={() => setSelected(candidate.id)}
            >
              {providerName(candidate)} <em>{count ?? '—'}</em>
              <span className="sr-only"> incidents listed</span>
            </button>
          )
        })}
      </div>
      <SourcePanel metric={metric} data={data} status={sources?.[metric.id]} loaded={loaded} />
      <div className="inc-links">
        <ExternalLink href={data?.url ?? metric.homepage}>{metric.name}</ExternalLink>
      </div>
    </>
  )
}
