import { feeds } from '../../shared/lib/registry.ts'
import { COVERAGE_LABELS } from '../../shared/lib/status.ts'
import { StatusDot } from '../../shared/ui/Coverage.tsx'
import { ExternalLink } from '../../shared/ui/UI.tsx'

const REPO = 'https://github.com/cp0x-org/defi-dna'

const vaultFeedNames = feeds
  .filter((feed) => feed.assesses === 'vault')
  .map((feed) => feed.name)
  .join(' and ')

const PROVENANCE = [
  [
    'feed',
    `Quoted verbatim from a risk feed, with its link and the date of its assessment where the feed gives one. For a feed that rates only vaults (${vaultFeedNames}), the headline is our count of the vaults it rates.`,
    'Risk intelligence and the dashboard cells',
  ],
  [
    'on-chain',
    'Read from Ethereum mainnet: the contract, the view function and the block.',
    'Governance',
  ],
  [
    'DefiLlama',
    'Ethereum TVL, 30-day trading volume and incident history, as DefiLlama publishes them.',
    'Overview and security incidents',
  ],
  [
    'dataset',
    'Incident lists from public research datasets and repositories: DeFiHackLabs, the ack3 H1 2026 DeFi Incident Dataset (version 1.0) and Mapping the DeFi Crime Landscape (version 2).',
    'Security incidents',
  ],
  [
    'curated',
    'Mappings between protocols and sources, and short notes where a source has nothing to show; written by hand in the repository and corrected by pull request.',
    'Notes on TVL and governance, and every mapping',
  ],
] as const

const FEEDS_CONSIDERED = [
  [
    'DeFiScan',
    'Decentralization stages: who controls keys, upgrades and admin powers, per deployment.',
    'In the registry',
  ],
  [
    'DeFiPunk’d',
    'Five risk dimensions per deployment: control, exit, autonomy, open access and verifiability.',
    'In the registry',
  ],
  ['Credora', 'Ratings of individual vaults.', 'In the registry, partial coverage'],
  [
    'Philidor Analytics',
    'Scores and tiers of individual vaults.',
    'In the registry, partial coverage',
  ],
  [
    'pigi.finance',
    'A rating of each protocol node, with its vaults in the formula.',
    'In the registry',
  ],
  [
    'DeFi Scoring (added by us)',
    'Protocol scores computed from public data by a published formula.',
    'In the registry',
  ],
  [
    'CuratorWatch',
    'Curator and vault data without a score or grade (“No composite score or letter grade”); no public API documented.',
    'Not in the registry: there is no assessment to quote',
  ],
  [
    'Block Analitica',
    'Risk dashboards, tooling and consulting for lending protocols.',
    'Not in the registry: no published ratings to quote',
  ],
  [
    'DeFi Sphere (a Block Analitica product)',
    'Risk scores for lending markets inside its app; no public API documented.',
    'Not yet: market-level scores without machine-readable access',
  ],
  [
    'Pharos',
    'Safety grades for stablecoins, with a public API.',
    'Not in the registry: it grades assets, not protocols',
  ],
  [
    'DeFi Saver',
    'Tools to manage and monitor lending positions.',
    'Not in the registry: it publishes no risk assessments',
  ],
  [
    'RiskLayer',
    'Protocol scores in a public beta.',
    'Not in the registry: the site did not respond, so its assessments could not be checked',
  ],
  [
    'Xerberus',
    'Its protocol ratings page was not available; its documentation now covers an MCP server for its forecasting club.',
    'Not in the registry: no protocol ratings to read',
  ],
  [
    'Zyfai Risk',
    'Scores of the pools approved for its own yield strategies; the API needs a key.',
    'Not in the registry: pool-level scores for its own strategies',
  ],
  [
    'LlamaRisk',
    'Research reports and monitoring for partner protocols such as Aave and Curve.',
    'Not yet: no machine-readable output; reports could be curated by hand later',
  ],
] as const

export const MethodologyPage = () => (
  <>
    <section className="page-intro">
      <span className="eyebrow">METHODOLOGY</span>
      <h1>How defidna reads, labels and sources what it shows.</h1>
      <p>
        defidna puts independent risk feeds for Ethereum DeFi protocols side by side, next to
        measurements read from public sources. This page says what the site does and does not do,
        how each cell of the protocol-by-feed matrix is labelled, where every value comes from, and
        which feeds were considered.
      </p>
    </section>

    <section className="reading-section">
      <div className="section-heading">
        <h2>What defidna does</h2>
      </div>
      <ul className="methodology-list">
        <li>
          Quotes each risk feed verbatim, on the feed’s own scale, with a link to the feed and the
          date of its assessment where the feed gives one.
        </li>
        <li>
          For a feed that rates only individual vaults ({vaultFeedNames}), the headline is our count
          of the vaults it rates; each vault’s rating is quoted as published.
        </li>
        <li>
          Reads governance parameters from Ethereum mainnet; every figure names the contract, the
          view function called and the block.
        </li>
        <li>
          Shows Ethereum TVL from DefiLlama, and DefiLlama’s 30-day Ethereum trading volume where
          TVL does not apply.
        </li>
        <li>
          Lists security incidents from each incident source on its own, never merged or added
          together.
        </li>
        <li>Collects every source twice a day and keeps the history of what changed.</li>
      </ul>
    </section>

    <section className="reading-section">
      <div className="section-heading">
        <h2>What defidna does not do</h2>
      </div>
      <ul className="methodology-list">
        <li>
          It gives no score, rating, rank or verdict of its own, and never combines feeds into one
          figure.
        </li>
        <li>
          It does not reword a feed: colours follow each feed’s own published scale, and where that
          scale gives no reading the value stays neutral.
        </li>
        <li>
          It does not fill gaps: a feed with nothing for a protocol is shown as not yet covered,
          never as a guess.
        </li>
      </ul>
      <p>
        These rules are the project charter,{' '}
        <ExternalLink href={`${REPO}/blob/main/CHARTER.md`}>CHARTER.md</ExternalLink>. Changing them
        follows the process the charter itself sets out.
      </p>
    </section>

    <section className="reading-section">
      <div className="section-heading">
        <div>
          <h2>Coverage labels</h2>
          <p>Every cell of the protocol-by-feed matrix carries one of four labels.</p>
        </div>
      </div>
      <div className="table-card">
        <div
          className="matrix-scroll methodology-scroll"
          tabIndex={0}
          aria-label="Coverage labels table"
        >
          <table className="registry-table">
            <thead>
              <tr>
                <th scope="col">Label</th>
                <th scope="col">Meaning</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <span className="coverage-label">
                    <StatusDot tone="neu" />
                    <span>{COVERAGE_LABELS.covered}</span>
                  </span>
                </td>
                <td>
                  The feed published an assessment of the protocol, or of its deployment on
                  Ethereum.
                </td>
              </tr>
              <tr>
                <td>
                  <span className="coverage-label">
                    <StatusDot tone="neu" partial />
                    <span>{COVERAGE_LABELS.partial}</span>
                  </span>
                </td>
                <td>
                  The feed rates individual vaults of the protocol, not the protocol itself:{' '}
                  {vaultFeedNames}. It says nothing about the quality of the reading.
                </td>
              </tr>
              <tr>
                <td>
                  <span className="coverage-label">
                    <StatusDot tone="none" />
                    <span>{COVERAGE_LABELS.none}</span>
                  </span>
                </td>
                <td>
                  The feed has published nothing we can map to the protocol. This is not a signal
                  about the protocol.
                </td>
              </tr>
              <tr>
                <td>
                  <span className="coverage-label">
                    <StatusDot tone="error" />
                    <span>{COVERAGE_LABELS.error}</span>
                  </span>
                </td>
                <td>
                  We could not read the feed, and there is no earlier value to show. Where an
                  earlier value exists it stays in the cell until a read succeeds. Either way this
                  is our failure, not a finding.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section className="reading-section">
      <div className="section-heading">
        <div>
          <h2>Data provenance</h2>
          <p>Every value on the site comes from one of these origins.</p>
        </div>
      </div>
      <div className="table-card">
        <div
          className="matrix-scroll methodology-scroll"
          tabIndex={0}
          aria-label="Data provenance table"
        >
          <table className="registry-table">
            <thead>
              <tr>
                <th scope="col">Tag</th>
                <th scope="col">What it is</th>
                <th scope="col">Where it appears</th>
              </tr>
            </thead>
            <tbody>
              {PROVENANCE.map(([tag, description, location]) => (
                <tr key={tag}>
                  <td>
                    <code>{tag}</code>
                  </td>
                  <td>{description}</td>
                  <td>{location}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section className="reading-section">
      <div className="section-heading">
        <div>
          <h2>Feeds considered</h2>
          <p>
            We took fourteen widely cited risk feeds as a starting point. Six feeds are in the
            registry today: five from that list and DeFi Scoring, which we added. What we found for
            the others, checked on 2 December 2026:
          </p>
        </div>
      </div>
      <div className="table-card">
        <div
          className="matrix-scroll methodology-scroll"
          tabIndex={0}
          aria-label="Feeds considered table"
        >
          <table className="registry-table">
            <thead>
              <tr>
                <th scope="col">Feed</th>
                <th scope="col">What it publishes</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {FEEDS_CONSIDERED.map(([name, description, status]) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td>{description}</td>
                  <td>{status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="page-end-note">
        To propose a feed, open an issue or a pull request with a link to its methodology and its
        data.
      </p>
    </section>

    <section id="corrections" className="contribute-panel" tabIndex={-1}>
      <span id="contribute" aria-hidden="true" />
      <div>
        <h2>Corrections</h2>
        <p>
          Anything on the site that looks wrong — a misquote, a stale value, a wrong mapping — is
          corrected in the repository: open an issue with the correction template, or a pull
          request. The steps are in the{' '}
          <ExternalLink href={`${REPO}#corrections`}>README</ExternalLink>.
        </p>
      </div>
    </section>
  </>
)
