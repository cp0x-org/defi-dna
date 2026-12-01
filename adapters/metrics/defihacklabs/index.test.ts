import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fakeContext } from '@defi-dna/core/testing'
import { normalizeMapping, type Mapping, type MetricResult, type Protocol } from '@defi-dna/core'
import { describe, expect, it } from 'vitest'
import mappingFile from './mapping.json' with { type: 'json' }
import adapter, { assignIds, parseReadme, parseUsd, type Prepared } from './index.ts'

/*
 * Fixtures are trimmed from the real README files of SunWeb3Sec/DeFiHackLabs
 * (fetched 2026-11-28). Dates, names, labels, losses and reference links are
 * real. The proof-of-concept paths and commands are removed, and the long
 * exploit descriptions of the newest entries are replaced by PLACEHOLDER text
 * of the same shape: the adapter must never store them, and neither should
 * this repository.
 */
const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')

const RAW = 'https://raw.githubusercontent.com/SunWeb3Sec/DeFiHackLabs/main'
const files = (): Record<string, unknown> => ({
  [`${RAW}/past/2021/README.md`]: fixture('past-2021.md'),
  [`${RAW}/past/2022/README.md`]: fixture('past-2022.md'),
  [`${RAW}/past/2023/README.md`]: fixture('past-2023.md'),
  [`${RAW}/past/2024/README.md`]: fixture('past-2024.md'),
  [`${RAW}/past/2025/README.md`]: fixture('past-2025.md'),
  [`${RAW}/README.md`]: fixture('README.md'),
})

/** The id the adapter gives an entry whose PoC file is at `path`. */
const idOf = (path: string) =>
  `defihacklabs:${createHash('sha256').update(path).digest('hex').slice(0, 12)}`
/** "line N" of the first line starting with `prefix`, as the parser reports a malformed entry. */
const lineOf = (text: string, prefix: string) =>
  `line ${text.split('\n').findIndex((line) => line.startsWith(prefix)) + 1}`

const protocol = (id: string): Protocol => ({ id, name: id, category: 'test' })

async function run(
  responses: Record<string, unknown> = files(),
  mapping: Mapping = {},
  now?: Date,
): Promise<{
  prepared: Prepared
  collect: (id: string) => Promise<MetricResult | null>
  log: string[]
}> {
  const log: string[] = []
  const ctx = {
    ...fakeContext(responses, { mapping, ...(now ? { now } : {}) }),
    log: (m: string) => void log.push(m),
  }
  const prepared = await adapter.prepare!(ctx)
  return {
    prepared,
    log,
    collect: (id) => adapter.collect({ protocol: protocol(id), ctx, prepared }),
  }
}

describe('parseUsd', () => {
  it('reads only a figure the source wrote in USD', () => {
    expect(parseUsd('$59 K')).toBe(59_000)
    expect(parseUsd('~$2M')).toBe(2_000_000)
    expect(parseUsd('~ $41M')).toBe(41_000_000)
    expect(parseUsd('120M USD')).toBe(120_000_000)
    expect(parseUsd('$11.6M')).toBe(11_600_000)
    expect(parseUsd('~240,000 US$')).toBe(240_000)
    expect(parseUsd('$3.5 million')).toBe(3_500_000)
    expect(parseUsd('$220,000')).toBe(220_000)
  })

  it('leaves token amounts, bare numbers and words alone', () => {
    for (const text of [
      '3,008 USDT',
      '52000',
      '4.5M',
      '~$80ETH',
      '~8.8 WBNB (~5.3K USD)',
      'Unclear',
      '11 Million $',
      '',
    ]) {
      expect(parseUsd(text)).toBeNull()
    }
  })
})

describe('parseReadme', () => {
  it('reads each header and loss variant and skips malformed entries', () => {
    const page = 'https://example.com/page'
    const y2024 = parseReadme(fixture('past-2024.md'), page)
    expect(y2024.incidents.map((i) => i.name)).toEqual(['CoW', 'MorphoBlue', 'AAVE', 'CompoundUni'])
    expect(y2024.malformed).toEqual([lineOf(fixture('past-2024.md'), '### 20240924-MARA')])

    const y2023 = parseReadme(fixture('past-2023.md'), page)
    // "### 20230207 - CowSwap - …": a dash after the date.
    expect(y2023.incidents.find((i) => i.day === '20230207')).toMatchObject({
      name: 'CowSwap',
      classification: 'Arbitrary External Call Vulnerability',
      amountUsd: 120_000,
      lossText: '~$120k',
    })
    // Two references: the first is kept, both on X.
    expect(y2023.incidents.find((i) => i.name === 'yearnFinance')?.source).toBe(
      'https://twitter.com/cmichelio/status/1646422861219807233',
    )

    // "#### Lost" and a fenced command block before the references.
    const y2021 = parseReadme(fixture('past-2021.md'), page)
    expect(y2021.incidents[0]).toMatchObject({
      name: 'Yearn YDai',
      amountUsd: null,
      lossText: '11 Million $',
    })
    expect(y2021.incidents[0]?.source).toBe(
      'https://github.com/yearn/yearn-security/blob/master/disclosures/2021-02-04.md',
    )
    const y2025 = parseReadme(fixture('past-2025.md'), page)
    expect(y2025.incidents.find((i) => i.name === 'BalancerV2')?.source).toBe(
      'https://x.com/BlockSecTeam/status/1986057732810518640',
    )

    // No Lost line, no reference: null loss, the file page as the source.
    const noLoss = parseReadme(
      '### 20220322 CompoundTUSDSweepTokenBypass - Insufficient validation\n\n#### Contract\n',
      page,
    )
    expect(noLoss.incidents[0]).toMatchObject({ amountUsd: null, source: page })
    expect(noLoss.incidents[0]).not.toHaveProperty('lossText')
  })

  it('keeps no long description and stops at the next section', () => {
    const parsed = parseReadme(fixture('README.md'), 'https://example.com')
    expect(parsed.stated).toBe(20)
    const sbold = parsed.incidents.find((i) => i.name === 'sBOLD')
    expect(sbold).toMatchObject({ classification: '', amountUsd: null })
    expect(sbold).not.toHaveProperty('lossText')
    expect(JSON.stringify(parsed)).not.toContain('PLACEHOLDER')
    expect(JSON.stringify(parsed)).not.toContain('forge')
    // The last entry ends at "## License"; nothing from that section is read.
    expect(parsed.incidents.at(-1)?.name).toBe('Curve LlamaLend')
    expect(JSON.stringify(parsed)).not.toContain('LICENSE')
  })
})

describe('assignIds', () => {
  const setProtocol = () =>
    parseReadme(fixture('README.md'), 'https://example.com').incidents.filter(
      (i) => i.name === 'SetProtocol',
    )
  const byId = (list: ReturnType<typeof setProtocol>) =>
    Object.fromEntries(assignIds(list).map((i) => [i.id, i.lossText ?? '']))

  it('keys each entry on its PoC path, so same-day entries of one name stay apart', () => {
    expect(byId(setProtocol())).toEqual({
      [idOf('src/test/2026-10/SetProtocolETHMACOAPY_exp.sol')]: '4.047988247781965824 WETH',
      [idOf('src/test/2026-10/SetProtocol_exp.sol')]: '5.083725683631735476 ETH',
    })
  })

  it('keeps every id when entries move or the source revises their loss, label or name', () => {
    const forward = assignIds(setProtocol()).map((i) => i.id)
    expect(assignIds([...setProtocol()].reverse()).map((i) => i.id)).toEqual([...forward].reverse())
    // Revise the mutable fields of both same-day entries, swapping their losses.
    const [a, b] = setProtocol()
    const revised = assignIds([
      { ...a!, lossText: b!.lossText, classification: 'Rounding', name: 'Set Protocol' },
      { ...b!, lossText: a!.lossText, source: 'https://example.com/new-link' },
    ])
    expect(revised.map((i) => i.id)).toEqual(forward)
  })

  it('falls back to the date and name, then to file order, only where it must', () => {
    const entry = { day: '20200101', name: 'X', classification: '', amountUsd: null, source: 's' }
    expect(assignIds([entry, entry]).map((i) => i.id)).toEqual([
      'defihacklabs:20200101:X',
      'defihacklabs:20200101:X#2',
    ])
    // Two entries that point at one PoC file: the date and name tell them apart.
    const shared = { ...entry, anchor: 'src/test/2022-07/Audius_exp.sol' }
    expect(assignIds([shared, { ...shared, day: '20220724' }]).map((i) => i.id)).toEqual([
      `${idOf('src/test/2022-07/Audius_exp.sol')}:20200101:X`,
      `${idOf('src/test/2022-07/Audius_exp.sol')}:20220724:X`,
    ])
    // The anchor itself never leaves the adapter.
    expect(JSON.stringify(assignIds([shared]))).not.toContain('src/test')
  })
})

describe('defihacklabs', () => {
  it('attributes only the entries mapping.json names, newest first', async () => {
    const { collect } = await run(files(), {
      curve: ['20230730 Curve', 'CurveBurner'],
      zerox: ['ZeroExSettler'],
    })

    const curve = await collect('curve')
    expect(curve?.value).toBe(2)
    expect(curve?.url).toBe('https://github.com/SunWeb3Sec/DeFiHackLabs')
    expect(curve?.note).toContain('not proof')
    expect(curve?.extra?.incidents).toEqual([
      {
        id: idOf('src/test/2023-08/CurveBurner_exp.sol'),
        date: '2023-08-02',
        name: 'CurveBurner',
        amountUsd: 36_000,
        lossText: '~$36K',
        classification: 'Lack Slippage Protection',
        returnedFunds: null,
        source:
          'https://medium.com/@Hypernative/exotic-culinary-hypernative-systems-caught-a-unique-sandwich-attack-against-curve-finance-6d58c32e436b',
      },
      {
        id: idOf('src/test/2023-07/Curve_exp01.sol'),
        date: '2023-07-30',
        name: 'Curve',
        amountUsd: 41_000_000,
        lossText: '~ $41M',
        classification: 'Vyper Compiler Bug && Reentrancy',
        returnedFunds: null,
        source: 'https://hackmd.io/@LlamaRisk/BJzSKHNjn',
      },
    ])
    // A token-denominated loss is kept as written, never priced.
    expect((await collect('zerox'))?.extra?.incidents?.[0]).toMatchObject({
      amountUsd: null,
      lossText: '3,008 USDT',
    })
    // Not mapped: no statement at all.
    expect(await collect('lido')).toBeNull()
  })

  it('says 0 for a mapped version the source lists nothing under', async () => {
    const { collect, log } = await run(files(), { spark: ['Spark'] })
    const spark = await collect('spark')
    expect(spark).toMatchObject({ value: 0, extra: { incidents: [] } })
    expect(spark?.note).toContain('not proof')
    expect(log).toContain('mapping: "Spark" matches no entry')
  })

  it('merges every file, newest first, and gives the same payload on every run', async () => {
    const first = await run()
    expect(first.prepared.incidents).toHaveLength(20)
    const days = first.prepared.incidents.map((i) => i.day)
    expect(days).toEqual([...days].sort().reverse())
    const again = await run()
    expect(again.prepared.incidents).toEqual(first.prepared.incidents)
  })

  it('keeps the id when the source revises an entry', async () => {
    const revised = files()
    revised[`${RAW}/past/2025/README.md`] = fixture('past-2025.md').replace(
      'Lost: 120M USD',
      'Lost: 128M USD',
    )
    const mapping = { 'balancer-v2': ['BalancerV2'] }
    const before = (await (await run(files(), mapping)).collect('balancer-v2'))?.extra
      ?.incidents?.[0]
    const after = (await (await run(revised, mapping)).collect('balancer-v2'))?.extra
      ?.incidents?.[0]
    expect(after?.id).toBe(before?.id)
    expect([before?.amountUsd, after?.amountUsd]).toEqual([120_000_000, 128_000_000])
  })

  it('logs mapping values and entries that need a person', async () => {
    const { log } = await run(files(), normalizeMapping(mappingFile))
    expect(log).toContain('README.md: 4 incidents')
    expect(log).toContain(
      `past/2024/README.md: skipped a malformed entry at ${lineOf(fixture('past-2024.md'), '### 20240924-MARA')}`,
    )
    expect(log.some((line) => line.startsWith('review: "20250612 AAVEBoost"'))).toBe(true)
    expect(
      log.some(
        (line) =>
          line.startsWith('review: "20230313 EulerFinance"') && line.endsWith('(no longer listed)'),
      ),
    ).toBe(true)
    // Every value in the real mapping.json names an entry the fixtures hold.
    expect(log.filter((line) => line.startsWith('mapping:'))).toEqual([])
  })

  it('accepts a year that has not been archived yet, and nothing else missing', async () => {
    const now = new Date('2027-01-05T00:00:00Z')
    const notArchived = { ...files(), [`${RAW}/past/2026/README.md`]: null }
    const { prepared, log } = await run(notArchived, {}, now)
    expect(prepared.incidents).toHaveLength(20)
    expect(log).toContain('past/2026/README.md: not published yet')

    // Moved: the year is in the archive and still in README.md — one copy each.
    const moved = { ...files(), [`${RAW}/past/2026/README.md`]: fixture('README.md') }
    expect((await run(moved, {}, now)).prepared.incidents).toHaveLength(20)

    // README.md no longer lists 2026 and the archive is missing: a dropped year.
    const dropped = {
      ...notArchived,
      [`${RAW}/README.md`]: '# DeFi Hacks Reproduce - Foundry\n\n0 incidents included.\n',
    }
    await expect(run(dropped, {}, now)).rejects.toThrow('README.md no longer lists 2026')
  })

  it('fails the run instead of emptying the column when the files change shape', async () => {
    // An archived year must exist: its 404 is a failure, not an empty year.
    await expect(run({ ...files(), [`${RAW}/past/2023/README.md`]: null })).rejects.toThrow('404')
    // A network failure (no response at all) fails prepare too.
    const noReadme = files()
    delete noReadme[`${RAW}/README.md`]
    await expect(run(noReadme)).rejects.toThrow('no fixture')
    // An archive with no entry in the expected format.
    await expect(
      run({ ...files(), [`${RAW}/past/2022/README.md`]: '## List of Past DeFi Incidents\n' }),
    ).rejects.toThrow('past/2022/README.md lists no incident')
    // Entries that no longer parse.
    await expect(
      run({
        ...files(),
        [`${RAW}/past/2023/README.md`]: fixture('past-2023.md')
          .replace('### 20230827 Balancer', '### 20230827-Balancer')
          .replace('### 20230802 CurveBurner', '### 20230802-CurveBurner'),
      }),
    ).rejects.toThrow('do not parse')
    // Far fewer entries than README.md says it holds.
    await expect(
      run({
        ...files(),
        [`${RAW}/README.md`]: fixture('README.md').replace('20 incidents', '400 incidents'),
      }),
    ).rejects.toThrow('README.md states 400')
  })
})
