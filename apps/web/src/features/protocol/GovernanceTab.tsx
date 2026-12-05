import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import type { IndexBundle, ProtocolDetail } from '@defi-dna/data'
import { GOVERNANCE_METRIC } from '../../shared/lib/registry.ts'
import { dateInfo } from '../../shared/lib/view.ts'
import { Linked } from '../../shared/ui/Linked.tsx'
import { GovernanceExtra } from './extra/MetricExtras.tsx'
import { IncidentSources } from './IncidentSources.tsx'
import { ExternalLink } from '../../shared/ui/UI.tsx'

/**
 * Who decides and how fast, as the protocol's governance contracts report it
 * on-chain, then the incidents each incident source lists. Facts about the
 * protocol; no feed opinions here.
 */
export const GovernanceTab = ({
  record,
  index = null,
}: {
  record: ProtocolDetail
  /** For when each incident source was last read; null while it loads. */
  index?: IndexBundle | null
}) => {
  const governance = record.metrics?.[GOVERNANCE_METRIC]
  const facts = governance?.extra?.facts
  const hasFacts = !!(governance && facts?.length)
  const gapNote = hasFacts ? undefined : governance?.note
  const factsNote = hasFacts ? governance.note : undefined
  const location = useLocation()
  const incidentsRef = useRef<HTMLElement>(null)

  // "Open incidents" lands on #incidents. The record loads after the layout has
  // already looked for the anchor, so the scroll happens here, once the block
  // exists. The mark follows on the next frame, holds, then fades.
  useEffect(() => {
    const node = incidentsRef.current
    if (!node || location.hash !== '#incidents') return
    node.scrollIntoView({ block: 'start' })
    node.focus({ preventScroll: true })
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let removeTimer = 0
    const frame = window.requestAnimationFrame(() => {
      node.classList.remove('anchor-flash')
      void node.offsetWidth
      node.classList.add('anchor-flash')
      removeTimer = window.setTimeout(() => node.classList.remove('anchor-flash'), 700)
    })
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(removeTimer)
      node.classList.remove('anchor-flash')
    }
  }, [location.hash])

  return (
    <div className="stack gov">
      <section className="card" id="governance">
        <div className="card-h">
          <h2>Governance</h2>
          <span className="aside">
            {gapNote && governance?.url
              ? 'curated note'
              : `read on-chain · data cut ${dateInfo(governance?.updatedAt ?? governance?.fetchedAt).label}`}
          </span>
        </div>
        <div className="card-b">
          {hasFacts ? (
            <GovernanceExtra value={governance.value} facts={facts} />
          ) : gapNote ? (
            <>
              <p className="muted">
                <Linked text={gapNote} />
              </p>
              {governance?.url ? <ExternalLink href={governance.url}>Source</ExternalLink> : null}
            </>
          ) : record.metrics ? (
            <p className="muted">
              No governance contracts are mapped for this version; nothing was read.
            </p>
          ) : (
            <p className="muted">
              What the governance contracts report could not be loaded. This is our failure, not an
              empty reading.
            </p>
          )}
        </div>
        <div className="card-f">
          <span>
            {factsNote ? (
              <>
                <Linked text={factsNote} /> Each fact names the view and the contract it was read
                from; open the contract on Etherscan (Contract → Read) to repeat it.
              </>
            ) : (
              <>
                Contracts, the views called on them and their sources are listed in systems.json in
                the repository.
                {gapNote ? null : ' A measured quantity — never combined with what a feed says.'}
              </>
            )}
          </span>
          {!gapNote && governance?.url ? (
            <ExternalLink href={governance.url}>Etherscan</ExternalLink>
          ) : null}
        </div>
      </section>

      <section className="card" id="incidents" ref={incidentsRef} tabIndex={-1}>
        <div className="card-h">
          <h2>Security incidents</h2>
          <span className="aside">each source as it lists them · never merged</span>
        </div>
        <div className="card-b">
          <IncidentSources record={record} sources={index?.sources} />
        </div>
      </section>
    </div>
  )
}
