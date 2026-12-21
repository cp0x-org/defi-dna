import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bundle } from './bundle.ts'
import { llmsFull, llmsIndex, renderCatalogHtml, SITE_URL } from './llms.ts'
import { listAdapters, paths, readJson } from './registry.ts'
import type { Feed, FeedAdapter, Protocol, ProtocolRecord } from './types.ts'

const alpha: Feed = {
  id: 'alpha',
  name: 'Alpha Feed',
  topic: 'Risk score',
  focus: 'Long alpha focus that only the full file needs.',
  shortFocus: 'Short alpha.',
  assesses: 'protocol',
  homepage: 'https://alpha.example',
  methodologyUrl: 'https://alpha.example/method',
  enabled: true,
  status: {
    rule: 'Alpha scores from 0 to 100; higher is riskier.',
    match: '^(\\d+)',
    bands: [{ from: 0, reading: 'positive' }],
  },
}

const beta: Feed = {
  id: 'beta',
  name: 'Beta & Co',
  topic: 'Vault risk',
  focus: 'Long beta focus.',
  assesses: 'vault',
  homepage: 'https://beta.example',
  enabled: true,
}

const aave: Protocol = {
  id: 'aave-v3',
  name: 'Aave v3',
  group: 'Aave',
  category: 'lending',
  description: 'Pooled lending.',
}
const lido: Protocol = { id: 'lido', name: 'Lido', category: 'liquid-staking' }

const catalog = { feeds: [alpha, beta], protocols: [aave, lido] }

const records: ProtocolRecord[] = [
  {
    protocolId: 'aave-v3',
    feeds: {
      alpha: {
        status: 'ok',
        since: '2026-12-01T00:00:00.000Z',
        value: '47 · red',
        updatedAt: '2026-12-01',
        url: 'https://alpha.example/aave',
        details: [
          { name: 'Trust', value: '50' },
          { name: 'Liveness', value: '71', description: 'not needed here' },
        ],
      },
      beta: { status: 'error', since: '2026-12-01T00:00:00.000Z' },
      ghost: {
        status: 'ok',
        since: '2026-12-01T00:00:00.000Z',
        value: 'ghost value',
        url: 'https://ghost.example/aave',
      },
    },
  },
]

const generatedAt = '2026-12-21T05:17:00.000Z'

/** The lines under `### <heading>`, up to the next heading of level 2 or 3. */
const section = (text: string, heading: string): string => {
  const start = text.indexOf(`\n### ${heading}\n`)
  expect(start, `### ${heading}`).toBeGreaterThanOrEqual(0)
  const rest = text.slice(start + 1)
  const next = rest.slice(1).search(/\n##+ /)
  return next < 0 ? rest : rest.slice(0, next + 1)
}

describe('llmsIndex', () => {
  const text = llmsIndex(catalog)
  const lines = text.split('\n')

  it('follows the llms.txt layout: title, summary, then link lists', () => {
    expect(lines[0]).toBe('# DeFi DNA Risk Intelligence by cp0x')
    expect(lines.some((line) => line.startsWith('> '))).toBe(true)
    expect(text.endsWith('\n')).toBe(true)
    expect(text).not.toContain('\n\n\n')
  })

  it('lists every feed it is given, in order, with its short description when it has one', () => {
    const a = lines.indexOf('- [Alpha Feed](https://alpha.example): Short alpha.')
    const b = lines.indexOf('- [Beta & Co](https://beta.example): Long beta focus.')
    expect(lines.indexOf('## Risk feeds')).toBeGreaterThanOrEqual(0)
    expect(a).toBeGreaterThan(lines.indexOf('## Risk feeds'))
    expect(b).toBeGreaterThan(a)
  })

  it('links every protocol to its page on the site', () => {
    expect(SITE_URL).toBe('https://defidna.io')
    const a = lines.indexOf('- [Aave v3](https://defidna.io/protocol/aave-v3): Pooled lending.')
    const l = lines.indexOf('- [Lido](https://defidna.io/protocol/lido)')
    expect(a).toBeGreaterThan(lines.indexOf('## Protocols'))
    expect(l).toBeGreaterThan(a)
  })

  it('points to the full readings, the data and the code', () => {
    expect(text).toContain('(https://defidna.io/llms-full.txt)')
    expect(text).toContain('(https://github.com/cp0x-org/defi-dna-data)')
    expect(text).toContain('(https://github.com/cp0x-org/defi-dna)')
  })
})

describe('llmsFull', () => {
  const text = llmsFull({ ...catalog, records, generatedAt })

  it('says when the data was collected and that no score is ours', () => {
    expect(text.startsWith('# DeFi DNA')).toBe(true)
    expect(text).toContain(generatedAt)
    expect(text.toLowerCase()).toContain('verbatim')
    expect(text.endsWith('\n')).toBe(true)
  })

  it('describes each feed with its own rule and links', () => {
    const feed = section(text, 'Alpha Feed')
    expect(feed).toContain('Long alpha focus that only the full file needs.')
    expect(feed).toContain('Alpha scores from 0 to 100; higher is riskier.')
    expect(feed).toContain('https://alpha.example')
    expect(feed).toContain('https://alpha.example/method')
    expect(section(text, 'Beta & Co')).toContain('Long beta focus.')
  })

  it('quotes what each feed published for a protocol, with its date and source', () => {
    const protocol = section(text, 'Aave v3')
    const lines = protocol.split('\n')
    expect(protocol).toContain('Pooled lending.')
    expect(protocol).toContain('https://defidna.io/protocol/aave-v3')
    const headline = lines.indexOf('- Alpha Feed: 47 · red')
    expect(headline).toBeGreaterThan(0)
    expect(lines.slice(headline + 1)).toEqual(
      expect.arrayContaining([
        '  - Assessed: 2026-12-01',
        '  - Source: https://alpha.example/aave',
        '  - Trust: 50',
        '  - Liveness: 71',
      ]),
    )
    expect(protocol).not.toContain('not needed here')
  })

  it('names the feeds that have nothing for a protocol instead of leaving them out silently', () => {
    expect(section(text, 'Aave v3').split('\n')).toContain('- No data: Beta & Co')
    expect(section(text, 'Lido').split('\n')).toContain('- No data: Alpha Feed, Beta & Co')
  })

  it('leaves out a feed that is not in the catalog', () => {
    expect(text).not.toContain('ghost value')
  })
})

describe('renderCatalogHtml', () => {
  const html = [
    '<meta name="description" content="Feeds (__DEFI_DNA_FEED_NAMES__)." />',
    '<meta property="og:description" content="Feeds (__DEFI_DNA_FEED_NAMES__)." />',
    '<script type="application/ld+json">{"description": "Feeds (__DEFI_DNA_FEED_NAMES__)."}</script>',
    '<ul><!-- defi-dna:feeds --></ul>',
    '<ul><!-- defi-dna:protocols --></ul>',
  ].join('\n')

  it('fills every marker from the catalog, escaped for HTML', () => {
    const out = renderCatalogHtml(html, catalog)
    expect(out).not.toContain('__DEFI_DNA_FEED_NAMES__')
    expect(out).not.toContain('defi-dna:')
    expect(out.split('Feeds (Alpha Feed, Beta &amp; Co).')).toHaveLength(4)
    expect(out).toContain('<li>Alpha Feed: Short alpha.</li>')
    expect(out).toContain('<li>Beta &amp; Co: Long beta focus.</li>')
    expect(out).toContain('<li><a href="/protocol/aave-v3">Aave v3</a></li>')
    expect(out).toContain('<li><a href="/protocol/lido">Lido</a></li>')
  })

  it('refuses a page that lost a marker, so a list cannot silently go stale again', () => {
    expect(() => renderCatalogHtml('<html></html>', catalog)).toThrow()
    expect(() =>
      renderCatalogHtml(html.replace('<!-- defi-dna:protocols -->', ''), catalog),
    ).toThrow()
  })
})

describe('the site reads its lists from the registry', () => {
  const read = (file: string) => fs.readFile(path.join(paths.root, file), 'utf8')

  it('keeps no hand-written list of feeds in index.html and no static llms.txt', async () => {
    const html = await read('apps/web/index.html')
    expect(html).toContain('__DEFI_DNA_FEED_NAMES__')
    expect(html).toContain('<!-- defi-dna:feeds -->')
    expect(html).toContain('<!-- defi-dna:protocols -->')
    expect(html).not.toContain('Philidor')
    expect(html).not.toContain('pigi.finance')
    await expect(
      fs.access(path.join(paths.root, 'apps/web/public/llms.txt')),
    ).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('renders index.html with every enabled feed in adapters/', async () => {
    const feeds: Feed[] = []
    for (const id of await listAdapters(paths.feeds)) {
      const feed = await readJson<Feed>(path.join(paths.feeds, id, 'feed.json'))
      if (feed.enabled) feeds.push(feed)
    }
    const { protocols } = await readJson<{ protocols: Protocol[] }>(paths.protocols)
    expect(feeds.map((feed) => feed.id)).toContain('foreshock')
    const out = renderCatalogHtml(await read('apps/web/index.html'), { feeds, protocols })
    for (const feed of feeds) expect(out).toContain(`<li>${feed.name.replace(/&/g, '&amp;')}:`)
    for (const protocol of protocols) expect(out).toContain(`href="/protocol/${protocol.id}"`)
  })

  it('serves llms-full.txt from the data repository, which the refresh workflow fills', async () => {
    const nginx = await read('apps/web/docker/nginx.conf')
    expect(nginx).toContain('location = /llms-full.txt')
    expect(nginx).toContain(
      'https://raw.githubusercontent.com/cp0x-org/defi-dna-data/main/llms-full.txt',
    )
    const workflow = await read('.github/workflows/refresh-data.yml')
    expect(workflow).toContain('cp apps/web/public/data/llms-full.txt data-repo/llms-full.txt')
    const add = workflow.split('\n').find((line) => line.includes('git -C data-repo add'))
    expect(add).toContain('llms-full.txt')
  })
})

describe('bundle', () => {
  let root: string
  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'data-llms-'))
  })
  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true })
  })

  it('writes llms-full.txt next to the data it is made from, outside the release manifest', async () => {
    const dir = path.join(root, 'generated')
    const web = path.join(root, 'public')
    await fs.mkdir(path.join(dir, 'protocols'), { recursive: true })
    await fs.writeFile(path.join(dir, 'protocols', 'aave-v3.json'), JSON.stringify(records[0]))
    await fs.writeFile(path.join(dir, 'metrics.json'), '{}')
    await fs.writeFile(path.join(dir, 'status.json'), JSON.stringify({ generatedAt, sources: {} }))
    const adapter = {} as FeedAdapter
    await bundle({
      dataDir: dir,
      webDir: web,
      registry: {
        feeds: [alpha, beta].map((feed) => ({ feed, adapter, mapping: {} })),
        metrics: [],
        disabledFeeds: [],
        protocols: [aave, lido],
      },
    })
    const text = await fs.readFile(path.join(web, 'llms-full.txt'), 'utf8')
    expect(text).toContain(generatedAt)
    expect(text).toContain('- Alpha Feed: 47 · red')
    const manifest = await readJson<{ files: Record<string, string> }>(
      path.join(web, 'manifest.json'),
    )
    expect(Object.keys(manifest.files)).not.toContain('llms-full.txt')
  })
})
