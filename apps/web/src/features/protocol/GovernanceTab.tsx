import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import type { IndexBundle, ProtocolDetail } from '@defi-dna/data'
import { GOVERNANCE_METRIC } from '../../shared/lib/registry.ts'
import { dateInfo } from '../../shared/lib/view.ts'
import { Linked } from '../../shared/ui/Linked.tsx'
import { GovernanceExtra } from './extra/MetricExtras.tsx'
import { IncidentSources } from './IncidentSources.tsx'
import { governanceSource } from './record.ts'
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
  const source = governanceSource(record)
  const hasFacts = !!facts?.length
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
            {hasFacts
              ? `${source} · data cut ${dateInfo(governance?.updatedAt ?? governance?.fetchedAt).label}`
              : source}
          </span>
        </div>
        <div className="card-b">
          {hasFacts && governance ? (
            <GovernanceExtra value={governance.value} facts={facts} />
          ) : governance?.note && governance.url ? (
            <>
              <p className="muted">
                <Linked text={governance.note} />
              </p>
              <ExternalLink href={governance.url}>Governance documentation</ExternalLink>
            </>
          ) : record.metrics && !governance?.note ? (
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
        {hasFacts && governance ? (
          <div className="card-f">
            <div>
              {governance.note ? <Linked text={governance.note} /> : null}
              <p>
                To check a value, open the address next to it on Etherscan. Under Contract → Read
                Contract, find the function named in that row.
              </p>
            </div>
            {governance.url ? <ExternalLink href={governance.url}>Etherscan</ExternalLink> : null}
          </div>
        ) : null}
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
