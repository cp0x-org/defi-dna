import fs from 'node:fs/promises'
import { createHash } from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { bundle } from './bundle.ts'
import { pull } from './pull.ts'
import { paths, readJson } from './registry.ts'
import { manifestFor, type Manifest } from './release.ts'
import type { Protocol } from './types.ts'

let root: string
let web: string
let id: string
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'data-release-'))
  web = path.join(root, 'public')
  id = (await readJson<{ protocols: Protocol[] }>(paths.protocols)).protocols[0]!.id
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await fs.rm(root, { recursive: true, force: true })
})

async function publish(tag: string) {
  const dir = path.join(root, 'generated')
  const generatedAt = tag === 'A' ? '2023-01-01T00:00:00.000Z' : '2023-02-01T00:00:00.000Z'
  const registry = {
    feeds: [],
    metrics: [],
    disabledFeeds: [],
    protocols: [{ id, name: 'Fixture', category: 'lending' }],
  }
  await fs.mkdir(path.join(dir, 'protocols'), { recursive: true })
  await fs.writeFile(
    path.join(dir, 'protocols', id + '.json'),
    JSON.stringify({ protocolId: id, feeds: {}, tag }),
  )
  await fs.writeFile(
    path.join(dir, 'metrics.json'),
    JSON.stringify({ [id]: { tvl: { value: tag === 'A' ? 1 : 2, fetchedAt: generatedAt } } }),
  )
  await fs.writeFile(path.join(dir, 'status.json'), JSON.stringify({ generatedAt, sources: {} }))
  await bundle({ dataDir: dir, webDir: web, registry })
  return readJson<Manifest>(path.join(web, 'manifest.json'))
}

it('publishes the bytes described by each manifest and retains the old release', async () => {
  const a = await publish('A')
  const b = await publish('B')
  expect(a.id).not.toBe(b.id)
  expect(a.files['changelog.json']).toBe(b.files['changelog.json'])
  for (const release of [a, b]) {
    for (const digest of Object.values(release.files)) {
      const body = await fs.readFile(path.join(web, 'objects', digest + '.json'))
      expect(createHash('sha256').update(body).digest('hex')).toBe(digest)
    }
  }
})

it('pulls an entire pinned release or leaves the previous local inputs untouched', async () => {
  const a = await publish('A')
  const b = await publish('B')
  const dir = path.join(root, 'pulled')
  const { dataUrl } = await readJson<{ dataUrl: string }>(paths.config)
  let current = a
  vi.stubGlobal('fetch', async (url: string) => {
    const file = url.slice(dataUrl.length + 1)
    if (file === 'manifest.json') {
      const chosen = current
      current = b
      return Response.json(chosen)
    }
    const body = await fs.readFile(path.join(web, file), 'utf8').catch(() => null)
    return new Response(body, { status: body ? 200 : 404 })
  })
  await pull({ dataDir: dir })
  const record = path.join(dir, 'protocols', id + '.json')
  expect(await readJson(record)).toMatchObject({ tag: 'A' })
  expect(await readJson(path.join(dir, 'metrics.json'))).toMatchObject({
    [id]: { tvl: { value: 1 } },
  })
  await fs.writeFile(path.join(web, 'objects', b.files['metrics.json'] + '.json'), '{}')
  await expect(pull({ dataDir: dir })).rejects.toThrow(b.id)
  expect(await readJson(record)).toMatchObject({ tag: 'A' })
})

it('removes obsolete publication names and preserves immutable objects', async () => {
  const a = await publish('A')
  const filename = 'protocols/' + id + '.json'
  const dir = path.join(root, 'generated')
  await fs.unlink(path.join(dir, filename))
  await fs.unlink(path.join(dir, 'status.json'))
  await bundle({
    dataDir: dir,
    webDir: web,
    registry: { feeds: [], metrics: [], disabledFeeds: [], protocols: [] },
  })
  const current = await readJson<Manifest>(path.join(web, 'manifest.json'))
  expect(current.files[filename]).toBeUndefined()
  await expect(fs.access(path.join(web, filename))).rejects.toMatchObject({ code: 'ENOENT' })
  expect(current.files['status.json']).toBeUndefined()
  expect(a.files['status.json']).toBeDefined()
  await expect(
    fs.access(path.join(web, 'objects', a.files[filename] + '.json')),
  ).resolves.toBeUndefined()
})

it('retains the original collection date after a legacy pull without status', async () => {
  const dir = path.join(root, 'pulled')
  const sha = 'e'.repeat(40)
  const stamp = '2021-01-01T00:00:00.000Z'
  const files: Record<string, unknown> = {
    'index.json': { generatedAt: stamp, rows: [] },
    'metrics.json': {},
    'changelog.json': [],
  }
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.includes('/commits/')) return Response.json({ sha })
    const file = url.split(sha + '/')[1]
    if (file && file in files) return Response.json(files[file])
    return new Response('', { status: 404 })
  })
  await pull({ dataDir: dir })
  const result = await bundle({
    dataDir: dir,
    webDir: web,
    registry: { feeds: [], metrics: [], disabledFeeds: [], protocols: [] },
  })
  expect(result.bundle.generatedAt).toBe(stamp)
  expect(
    (await readJson<Manifest>(path.join(web, 'manifest.json'))).files['status.json'],
  ).toBeUndefined()
})

it.each(['{', 'null', '{}'])(
  'a damaged input cannot prune the last good copy (%s)',
  async (broken) => {
    const first = await publish('A')
    const dir = path.join(root, 'generated')
    const filename = 'protocols/' + id + '.json'
    const registry = {
      feeds: [],
      metrics: [],
      disabledFeeds: [],
      protocols: [{ id, name: 'Fixture', category: 'lending' }],
    }
    await fs.writeFile(path.join(dir, filename), broken)
    await expect(bundle({ dataDir: dir, webDir: web, registry })).rejects.toThrow()
    expect(await readJson(path.join(web, 'manifest.json'))).toEqual(first)
    expect(await readJson(path.join(web, filename))).toMatchObject({ tag: 'A' })
  },
)

it('keeps the exact new spelling on case-only protocol renames', async () => {
  const old = await publish('A')
  const file = 'protocols/' + id + '.json'
  await fs.rename(path.join(web, file), path.join(web, 'protocols/' + id.toUpperCase() + '.json'))
  const current = await publish('B')
  expect(await fs.readdir(path.join(web, 'protocols'))).toEqual([id + '.json'])
  expect(await readJson(path.join(web, file))).toMatchObject({ tag: 'B' })
  expect(current.files[file]).not.toBe(old.files[file])
})

it.each(['record', 'status', 'metrics', 'changelog'])(
  'refuses a structurally invalid %s before installation',
  async (kind) => {
    const dir = path.join(root, 'pulled')
    const revision = 'd'.repeat(40)
    const stamp = '2023-09-01T00:00:00.000Z'
    const filename = 'protocols/' + id + '.json'
    const files: Record<string, unknown> = {
      'index.json': { generatedAt: stamp, rows: [{ id, feeds: {} }] },
      'metrics.json': {},
      'changelog.json': [],
      [filename]: { protocolId: id, feeds: {}, tag: 'before' },
    }
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.includes('/commits/')) return Response.json({ sha: revision })
      const file = url.split(revision + '/')[1]
      if (file && file in files) return Response.json(files[file])
      return new Response('', { status: 404 })
    })
    await pull({ dataDir: dir })
    files[filename] = { protocolId: id, feeds: kind === 'record' ? [] : {}, tag: 'after' }
    if (kind === 'status') files['status.json'] = null
    if (kind === 'metrics') files['metrics.json'] = []
    if (kind === 'changelog') files['changelog.json'] = {}
    await expect(pull({ dataDir: dir })).rejects.toThrow()
    expect(await readJson(path.join(dir, filename))).toMatchObject({ tag: 'before' })
    expect(await readJson(path.join(dir, 'metrics.json'))).toEqual({})
  },
)

it('keeps the previous compatibility tree when an output cannot be installed', async () => {
  const original = await publish('A')
  const before = path.join(web, 'protocols', id + '.json')
  await fs.mkdir(path.join(root, 'empty'))
  const index = path.join(web, 'index.json')
  await fs.rename(index, index + '.bak')
  await fs.mkdir(index)
  await expect(
    bundle({
      dataDir: path.join(root, 'empty'),
      webDir: web,
      registry: { feeds: [], metrics: [], disabledFeeds: [], protocols: [] },
    }),
  ).rejects.toThrow()
  expect(await readJson(before)).toMatchObject({ tag: 'A' })
  expect(await readJson(path.join(web, 'manifest.json'))).toEqual(original)
})

it('restores every compatibility file if replacing the manifest fails', async () => {
  const original = await publish('A')
  const before = await fs.readFile(path.join(web, 'index.json'))
  const rename = fs.rename
  const hook = vi.spyOn(fs, 'rename').mockImplementation(async (from, to) => {
    if (String(to) === path.join(web, 'manifest.json') && String(from).endsWith('.tmp'))
      throw Error('simulated manifest failure')
    await rename(from, to)
  })
  try {
    await expect(publish('B')).rejects.toThrow('simulated manifest failure')
  } finally {
    hook.mockRestore()
  }
  expect(await readJson(path.join(web, 'manifest.json'))).toEqual(original)
  expect(await readJson(path.join(web, 'protocols', id + '.json'))).toMatchObject({ tag: 'A' })
  expect(await fs.readFile(path.join(web, 'index.json'))).toEqual(before)
  expect(
    (await fs.readdir(web)).filter((name) => name.endsWith('.tmp') || name.endsWith('.bak')),
  ).toEqual([])
})

it('rejects a manifest with colliding logical records before fetching any object', async () => {
  const m = await publish('A')
  const record = 'protocols/' + id + '.json'
  const ambiguous = await manifestFor({
    ...m.files,
    ['protocols/' + id.toUpperCase() + '.json']: m.files[record]!,
  })
  let requests = 0
  vi.stubGlobal('fetch', async () => {
    requests++
    return Response.json(ambiguous)
  })
  await expect(pull({ dataDir: path.join(root, 'pull') })).rejects.toThrow(
    /ambiguous|invalid release/i,
  )
  expect(requests).toBe(1)
})

it.each([true, false])(
  'pull uses one spelling and preserves unchanged file bytes, rename=%s',
  async (rename) => {
    const dir = path.join(root, 'received')
    const name = rename ? id.toUpperCase() : id
    const stamp = '2025-02-01T00:00:00Z'
    const change = {
      ts: stamp,
      feedId: 'one',
      protocolName: 'Sample',
      protocolId: name,
      from: null,
      to: 'A',
    }
    const metric = { tvl: { value: 1, fetchedAt: stamp } }
    const files: Record<string, unknown> = {
      'index.json': { generatedAt: stamp, rows: [{ id: name, feeds: {} }] },
      'metrics.json': { [name]: metric },
      'changelog.json': [change],
      ['protocols/' + name + '.json']: { protocolId: name, feeds: {} },
    }
    const revision = 'b'.repeat(40)
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.includes('/commits/')) return Response.json({ sha: revision })
      const file = url.split(revision + '/')[1]
      return file && file in files ? Response.json(files[file]) : new Response('', { status: 404 })
    })
    await pull({ dataDir: dir })
    expect(await readJson(path.join(dir, 'protocols/' + id + '.json'))).toMatchObject({
      protocolId: id,
    })
    expect(await readJson(path.join(dir, 'metrics.json'))).toEqual({ [id]: metric })
    expect(await readJson(path.join(dir, 'index.json'))).toMatchObject({ rows: [{ id }] })
    expect(await readJson(path.join(dir, 'changelog.json'))).toEqual([
      { ...change, protocolId: id },
    ])
    if (!rename)
      for (const [file, body] of Object.entries(files))
        expect(await fs.readFile(path.join(dir, file), 'utf8')).toBe(JSON.stringify(body))
  },
)
