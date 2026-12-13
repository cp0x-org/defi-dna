import { createHash } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { configureDataClient, loadIndex, loadMetrics, loadProtocol } from './index.ts'

const base = 'https://feed.test/'
const hash = (text: string) => createHash('sha256').update(text).digest('hex')
const data = new Map<string, string>()
const publish = (version: string) => {
  const bodies: Record<string, unknown> = {
    'index.json': { generatedAt: version, rows: [{ id: 'alpha' }] },
    'metrics.json': { alpha: { tvl: { value: version } } },
    'changelog.json': [],
    'protocols/alpha.json': { protocolId: 'alpha', feeds: { source: { updatedAt: version } } },
  }
  const files: Record<string, string> = {}
  for (const key of Object.keys(bodies).sort()) {
    const body = JSON.stringify(bodies[key])
    const digest = hash(body)
    files[key] = digest
    data.set(base + key, body)
    data.set(base + 'objects/' + digest + '.json', body)
  }
  const id = hash(JSON.stringify(Object.entries(files)))
  data.set(base + 'manifest.json', JSON.stringify({ format: 1, id, files }))
  return { id, url: base + 'objects/' + files['protocols/alpha.json'] + '.json' }
}

beforeEach(() => {
  data.clear()
  data.set('/config.json', JSON.stringify({ dataUrl: base }))
  vi.stubGlobal('location', { href: 'https://app.test/' })
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async (url: string) =>
        new Response(data.get(String(url)) ?? '', { status: data.has(String(url)) ? 200 : 404 }),
    ),
  )
  configureDataClient({ configUrl: '/config.json' })
})
afterEach(() => vi.unstubAllGlobals())

it('pins the first release until the reader explicitly switches', async () => {
  publish('A')
  const [index, metrics] = await Promise.all([loadIndex(), loadMetrics()])
  expect(index.generatedAt).toBe('A')
  expect(metrics['alpha']).toMatchObject({ tvl: { value: 'A' } })
  publish('B')
  expect(await loadProtocol('alpha')).toMatchObject({
    feeds: { source: { updatedAt: 'A' } },
    metrics: { tvl: { value: 'A' } },
  })
  configureDataClient({ configUrl: '/config.json' })
  expect((await loadIndex()).generatedAt).toBe('B')
  expect(await loadProtocol('alpha')).toMatchObject({
    feeds: { source: { updatedAt: 'B' } },
    metrics: { tvl: { value: 'B' } },
  })
})

it('keeps missing and corrupted records bound to the original release on retry', async () => {
  const first = publish('A')
  const original = data.get(first.url)!
  await loadIndex()
  const next = publish('B')
  data.delete(first.url)
  await expect(loadProtocol('alpha')).rejects.toThrow(first.id)
  data.set(first.url, data.get(next.url)!)
  await expect(loadProtocol('alpha')).rejects.toThrow(first.id)
  data.set(first.url, original)
  expect(await loadProtocol('alpha')).toMatchObject({ feeds: { source: { updatedAt: 'A' } } })
})

it('rejects a mutable data directory without a manifest and an invalid manifest', async () => {
  publish('A')
  data.delete(base + 'manifest.json')
  await expect(loadIndex()).rejects.toThrow()
  data.set(base + 'manifest.json', JSON.stringify({ format: 1, id: 'bad', files: {} }))
  await expect(loadIndex()).rejects.toThrow()
})

it('pins a GitHub branch before reading a legacy publication', async () => {
  const branch = 'https://raw.githubusercontent.com/org/data/main/'
  const sha = 'e'.repeat(40)
  data.set('/config.json', JSON.stringify({ dataUrl: branch }))
  data.set('https://api.github.com/repos/org/data/commits/main', JSON.stringify({ sha }))
  data.set(
    branch.replace('main', sha) + 'index.json',
    JSON.stringify({ generatedAt: 'pinned', rows: [] }),
  )
  data.set(branch + 'index.json', JSON.stringify({ generatedAt: 'moving', rows: [] }))
  expect((await loadIndex()).generatedAt).toBe('pinned')
})
