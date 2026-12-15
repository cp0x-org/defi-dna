# defidna

Live at [defidna.io](https://defidna.io/).

**defidna** is an open-source, neutral aggregator of DeFi risk intelligence for
Ethereum mainnet protocols. It aggregates published assessments from
[Credora](https://www.credora.network), [DeFiScan](https://www.defiscan.info),
[DeFiPunk’d](https://defipunkd.com), [DeFi Scoring](https://defiscoring.com),
[Foreshock](https://foreshock.tech) (a protocol risk score from 0 to 100 with
its band and reading date, from the export Foreshock publishes for this project),
[DeFi Sentinel](https://defisentinel.org) (a protocol rating from AAA to C with
a score out of 100, from its Partner API),
[ETHBEAT](https://ethbeat.org/defi/liquid-staking),
[Philidor Analytics](https://analytics.philidor.io) and
[pigi.finance](https://pigi.finance) verbatim side by side, with each source
link and assessment date. The dashboard shows coverage across 26 Ethereum
mainnet protocol versions (including Aave, Morpho, Lido, Compound, Uniswap,
Curve, Balancer, Euler, Spark, Pendle, Fluid, Liquity, Gearbox, Rocket Pool and
Yearn); it does not compute its own score, rating or ranking. See the
[project charter](CHARTER.md) for the rules behind this approach.

The dashboard tracks protocol versions separately, one row per version: its
TVL, a ring with one segment per feed, when a feed's value last changed, and
the incidents DefiLlama records. Every feed is coloured on one scale, by the
rule in its `feed.json` (`status`): the feed's own words, or cut points on its
score that the rule states; data whose scale gives no reading is neutral, and
no data is grey. No feed's value appears there. Opening a protocol shows each
feed's value, words, source link and assessment date. Feeds measure different
things, so their values are not merged.

## Repository layout

This is an npm workspaces monorepo. The root contains shared tooling and
documentation; the application and pipeline live in workspaces.

```text
registry/protocols.json      Protocol versions and their dashboard groups
adapters/feeds/<id>/         Risk feeds: metadata, mappings and collectors
adapters/metrics/<id>/       Independent measurements, such as TVL and incidents
packages/core/              Types, HTTP cache, collection and bundling
packages/data-client/       Runtime data reader for the frontend
apps/pipeline/              Collection and bundling CLI
apps/web/                   React and Vite dashboard
```

The registry and adapter metadata are maintained by hand and compiled into the
frontend. Generated data is not kept in this repository: the
[refresh workflow](.github/workflows/refresh-data.yml) publishes it to
[cp0x-org/defi-dna-data](https://github.com/cp0x-org/defi-dna-data). The site
reads data at runtime from the URL in `config.json`. The container uses
[configs/config.json](configs/config.json), which points to that
repository; the local frontend defaults to `./data`, a git-ignored local copy.
This allows data updates without rebuilding the site.

## Development

Requires [Node.js](https://nodejs.org/) 24 or newer and npm 11 or newer. The
expected Node version is in `.nvmrc`.

```bash
npm ci
npm run pull         # local copy of the published data
npm run dev          # local dashboard at http://localhost:5173
```

`npm ci` installs all workspaces and sets up the Git hooks. `npm run pull`
downloads the published data from `defi-dna-data` into `data/` and
`apps/web/public/data/`; both are git-ignored. To collect current data from the
feeds instead, run `npm run refresh`; this makes network requests and replaces
the local copy. Running `pull` first lets a local collection carry previous
values forward, as the scheduled workflow does.

| Command                                   | Purpose                                                                      |
| ----------------------------------------- | ---------------------------------------------------------------------------- |
| `npm run collect`                         | Collect feeds into `data/protocols/*.json`, metrics into `data/metrics.json` |
| `npm run bundle`                          | Build `data/index.json` and copy generated data to the web app               |
| `npm run refresh`                         | Collect, then bundle                                                         |
| `npm run pull`                            | Download the published data into `data/` and the web app                     |
| `npm run dev`                             | Start the dashboard                                                          |
| `npm run build`                           | Build the dashboard; it reads data at runtime                                |
| `npm run preview`                         | Preview the built dashboard                                                  |
| `npm run lint` / `npm run lint:fix`       | Check or fix lint issues                                                     |
| `npm run format:check` / `npm run format` | Check or apply formatting                                                    |
| `npm run typecheck`                       | Type-check the pipeline, adapters and frontend                               |
| `npm test`                                | Run the adapter unit tests                                                   |

The collection commands accept `--protocol`, `--source`, `--offline` and
`--verbose`. For example:

```bash
npm run collect -- --source defiscan --protocol aave-v3 --verbose
npm run collect -- --offline
```

`--offline` reads the local HTTP cache; it requires an earlier online collection
for the requested sources. The Git hook runs formatting, linting and type
checking on commits. The [checks workflow](.github/workflows/checks.yml) runs
the same plus tests and a build on every pull request.

The scheduled [refresh workflow](.github/workflows/refresh-data.yml) runs twice a
day and can also be started manually. It restores the previous snapshot before
collecting, then commits `index.json`, `protocols/*.json`, `metrics.json`,
`changelog.json`, `status.json`, `manifest.json` and new content-addressed objects
to `main` in the separate `cp0x-org/defi-dna-data` repository. To enable the
cross-repository push, add a `DEFI_DNA_DATA_TOKEN` Actions secret to this
repository. It must grant Contents read and write access to `defi-dna-data`.

A tab selects one [data release](docs/immutable-releases.md). **Try again**
retries the selected file in that release. **Load latest release** starts a
new page load. A custom data host must serve `manifest.json` and the
referenced files in `objects/`. Keep previous objects available when
publishing. For GitHub data predating manifests, the reader resolves one
commit before requesting any files.

The pigi.finance feed needs an API key. Add it as a `PIGI_API_KEY` Actions
secret for the workflow, and as `PIGI_API_KEY` in a local `.env` (see
`.env.example`) for local collection. Without it the run skips pigi: the
column keeps its previous values and the run reports it once. Offline runs
need no key. An online run makes about twelve pigi requests (the node listing
and one per mapped protocol), so two scheduled runs a day use about 730 of the
free plan's 1,000 requests a month; manual and local runs draw on the same
quota.

The Credora feed needs an API key too: `CREDORA_API_KEY`, as an Actions
secret and in the local `.env`. Credora whitelists API access on request
(the form is linked from its API documentation). One request per run reads
every Ethereum rating; offline runs replay the last response and need no key.

The DeFi Sentinel feed reads its Partner API with a key issued by the DeFi
Sentinel team: `DEFISENTINEL_API_KEY`, as an Actions secret and in the local
`.env`. A run makes about twenty requests (three listing pages and one per
mapped protocol), under the documented limit of 60 a minute; responses are
cached for a day, as DeFi Sentinel caches them. Offline runs need no key.

## Docker

```bash
docker compose up --build    # http://127.0.0.1:8080
```

The image serves the static app. Docker Compose mounts
`configs/config.json`, which chooses where the app reads generated data. To
serve from a repository subpath, set `DEFI_DNA_BASE=/defi-dna/` for the build.

A prebuilt image is published to the GitHub Container Registry by the
[Docker image workflow](.github/workflows/docker-image.yml), started by hand
on a branch (a preview tagged `<branch>-<sha>`) or on a `vX.Y.Z` tag (a
release tagged `X.Y.Z` and `latest`). Its job summary prints the image
reference and a `docker-compose.yml` that runs it against the published data,
so a build can be checked on any machine with Docker.

By default, port 8080 is bound to the host's loopback address. If a reverse
proxy runs in another Docker container and connects through
`host.docker.internal:8080`, set `DEFI_DNA_BIND_IP` to the host's Docker bridge
address in the project's `.env` file (copy `.env.example`; for example,
`DEFI_DNA_BIND_IP=172.17.0.1`), then recreate the app with
`docker compose up -d --build`. The bridge address must match where
`host.docker.internal` resolves inside the proxy container.

## Sources and contributions

Risk feeds currently include [DeFiScan](https://www.defiscan.info),
[Philidor](https://analytics.philidor.io),
[pigi.finance](https://pigi.finance),
[DeFi Scoring](https://defiscoring.com),
[DeFi Sentinel](https://defisentinel.org) (protocol ratings from its Partner
API, which needs `DEFISENTINEL_API_KEY`),
[DeFiPunk'd](https://defipunkd.com) (five risk dimensions per deployment),
[Credora](https://www.credora.network) (vault ratings) and
[ETHBEAT](https://ethbeat.org/defi/liquid-staking) (the six cells of its
liquid staking risk comparison, each with ETHBEAT's own sentiment) and
[ETHBEAT CROPS](https://ethbeat.org/crops) (four-property reviews — censorship
resistance, open source, privacy, security — attested onchain). Independent
measurements come from DefiLlama's Ethereum TVL and incident history, and from
Ethereum mainnet itself: the governance metric reads timelock delays, multisig
thresholds and voting parameters over JSON-RPC (`ETH_RPC_URL`; a public
endpoint is used when it is not set). Every contract and every view it calls is
listed in `adapters/metrics/governance/systems.json`, so each figure can be
repeated on Etherscan. Where a seed protocol has no Ethereum TVL (CoW Swap and
0x are DEX aggregators), its page shows DefiLlama's 30-day Ethereum trading
volume instead (`adapters/metrics/volume`). A row with no TVL or no governance
to read carries a short curated note with its source, kept in
`adapters/metrics/tvl/notes.json` and `adapters/metrics/governance/notes.json`.
A feed with no data for a protocol is
distinct from a collection error; a failed refresh retains the previous value.

Incident lists come from DefiLlama and from
[DeFiHackLabs](https://github.com/SunWeb3Sec/DeFiHackLabs) (its README
files, matched to a protocol version only by the entry names in
`adapters/metrics/defihacklabs/mapping.json`) and from the
[ack3 H1 2026 DeFi Incident Dataset](https://doi.org/10.5281/zenodo.21906487),
version 1.0 (a dated release covering incidents from 1 January to 29 June
2026, matched only by the incident ids in `adapters/metrics/ack3/mapping.json`;
it is not a live feed), and from the static dataset
[Mapping the DeFi Crime Landscape](https://doi.org/10.5281/zenodo.14706760),
version 2 (events from 2013 to 2022, matched only by the record keys in
`adapters/metrics/defi-crime-landscape/mapping.json`; never for an event its
authors code as the protocol's own wrongdoing). The protocol page shows each
source in its own tab, with its own count and figures; the dashboard counts
DefiLlama's list only. Incident lists are never merged or added together.

A feed enters the registry when it meets the
[inclusion criteria](CHARTER.md#which-feeds-are-in-the-registry) in section 5 of
the charter. To add one, copy `adapters/feeds/_template/`, provide its metadata
and protocol mapping, then implement `collect()` in `index.ts`. See the
[adapter guide](adapters/README.md) and
[output schema](adapters/feeds/feed-output.schema.json).

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md), the
[Code of Conduct](CODE_OF_CONDUCT.md) and [SECURITY.md](SECURITY.md).

## Corrections

defidna quotes its sources and never edits what they say; a correction fixes how a source is
quoted, mapped or labelled. Typical cases:

- a feed is quoted wrongly, or a link points to the wrong page;
- a value is stale, or a failed refresh kept an old value in a cell;
- a protocol is mapped to the wrong entry of a feed, of DefiLlama or of a governance system;
- a curated note is wrong or out of date.

Where each thing lives:

- protocols and their versions: `registry/protocols.json`;
- how a feed or a measurement maps to each protocol: `adapters/feeds/<feed>/mapping.json` and
  `adapters/metrics/<metric>/mapping.json`;
- governance contracts and the views read on them: `adapters/metrics/governance/systems.json`;
- notes for rows with no TVL or no governance to read: `adapters/metrics/tvl/notes.json` and
  `adapters/metrics/governance/notes.json`.

The published data in [cp0x-org/defi-dna-data](https://github.com/cp0x-org/defi-dna-data) is
generated from these files by the collection run and is never edited by hand: fix the source here,
and the next run publishes the change.

1. Open an issue with the **Correction** template, or a pull request that changes the files above.
2. Link the source that shows the correct value: the feed's own page, the contract on Etherscan or
   the DefiLlama page.
3. A maintainer listed in `.github/CODEOWNERS` checks the change against that source. Once merged,
   a corrected mapping or note reaches defidna.io with the next collection run (twice a day); a
   change to `registry/protocols.json` also needs the site to be rebuilt and deployed.
   A corrected feed headline also appears in the changelog.

## License

Licensed under [AGPL-3.0-only](LICENSE). Assessments quoted from third-party
feeds remain their providers' content and retain attribution and source links.
The incident data taken from DeFiHackLabs (date, name, label, loss and
reference link of each entry; no proof-of-concept code) is SunWeb3Sec's work,
licensed under the
[Apache License 2.0](https://github.com/SunWeb3Sec/DeFiHackLabs/blob/main/LICENSE).
The incident data taken from the ack3 dataset is: ack3. (2026). _The ack3 H1
2026 DeFi Incident Dataset: Audit Coverage and Incident Data_ (Version 1.0)
[Data set]. ACK3 LTD. https://doi.org/10.5281/zenodo.21906487, licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). defidna keeps each
listed incident's id, date, name, chains, loss estimate, short attack
description, evidence grade, source count and one source link, and leaves out
the audit history and descriptions longer than 120 characters. The data
taken from Carpentier-Desjardins, Paquet-Clouston, Kitzler and Haslhofer,
_Mapping the DeFi Crime Landscape: An Evidence-based Picture_ (dataset,
version 2), https://doi.org/10.5281/zenodo.14706760, is licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). defidna keeps each
listed event's record key, date, actor, stolen amount, the authors' coding and
one reference link; it never keeps the aggregators' summaries, which are
De.Fi's, SlowMist's and ChainSec's text and not covered by that licence.
