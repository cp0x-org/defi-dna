import { createHash } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openRelease } from '@defi-dna/core/release'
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

it('does not bypass the manifest when the first publication races the branch lookup', async () => {
  const branch = 'https://raw.githubusercontent.com/org/data/main/'
  const sha = 'f'.repeat(40)
  const root = branch.replace('main', sha)
  const publication = publish('A')
  data.set('https://api.github.com/repos/org/data/commits/main', JSON.stringify({ sha }))
  data.set(root + 'manifest.json', data.get(base + 'manifest.json')!)
  data.set(root + 'index.json', JSON.stringify({ rows: [] }))
  const chosen = await openRelease(branch)
  expect(chosen.id).toBe(publication.id)
  await expect(chosen.read('index.json')).rejects.toThrow(publication.id)
})

it.each(['heads', 'tags'])(
  'resolves a fully qualified %s ref before accessing the data subdirectory',
  async (kind) => {
    const repo = 'https://raw.githubusercontent.com/org/data/'
    const sha = 'c'.repeat(40)
    const ref = 'refs/' + kind + '/release'
    data.set(
      'https://api.github.com/repos/org/data/commits/' + encodeURIComponent(ref),
      JSON.stringify({ sha }),
    )
    data.set(repo + sha + '/snapshot/index.json', '{"rows":[]}')
    const chosen = await openRelease(repo + ref + '/snapshot')
    expect(await chosen.read('index.json')).toBe('{"rows":[]}')
    expect(await chosen.read('status.json')).toBeNull()
    await expect(chosen.read('metrics.json')).rejects.toThrow('404')
  },
)

it.each(['heads', 'tags'])('resolves a nested %s ref and its data directory', async (kind) => {
  const sha = '7'.repeat(40)
  const repo = 'https://raw.githubusercontent.com/org/data/'
  const ref = 'refs/' + kind + '/release/v1'
  data.set(
    'https://api.github.com/repos/org/data/commits/' + encodeURIComponent(ref),
    JSON.stringify({ sha }),
  )
  data.set(repo + sha + '/snapshot/index.json', '{"rows":[]}')
  const result = await openRelease(repo + ref + '/snapshot')
  expect(await result.read('index.json')).toBe('{"rows":[]}')
})

it('treats status as optional only when it was not promised', async () => {
  const sha = '9'.repeat(40)
  data.set('https://api.github.com/repos/org/data/commits/main', JSON.stringify({ sha }))
  const release = await openRelease('https://raw.githubusercontent.com/org/data/main')
  expect(await release.read('status.json')).toBeNull()
  publish('A')
  const manifest = JSON.parse(data.get(base + 'manifest.json')!) as {
    files: Record<string, string>
  }
  manifest.files['status.json'] = hash('{}')
  const id = hash(JSON.stringify(Object.entries(manifest.files).sort()))
  data.set(base + 'manifest.json', JSON.stringify({ ...manifest, id }))
  const promised = await openRelease(base)
  await expect(promised.read('status.json')).rejects.toThrow(id)
})

it('verifies hashes on an HTTP origin without Web Crypto', async () => {
  vi.stubGlobal('crypto', {})
  const a = publish('A')
  expect((await loadIndex()).generatedAt).toBe('A')
  data.set(a.url, '{}')
  await expect(loadProtocol('alpha')).rejects.toThrow('Checksum mismatch')
})

it('reports the selected release when a detail retry succeeds without the index', async () => {
  const reader = await import('./index.ts')
  const seen: (string | null)[] = []
  const unsubscribe = reader.subscribeRelease(() => seen.push(reader.selectedReleaseId()))
  try {
    await expect(loadProtocol('alpha')).rejects.toThrow()
    const a = publish('A')
    await loadProtocol('alpha')
    expect(seen).toEqual([a.id])
    reader.configureDataClient({ configUrl: '/next.json' })
    expect(seen).toEqual([a.id, null])
  } finally {
    unsubscribe()
  }
})
