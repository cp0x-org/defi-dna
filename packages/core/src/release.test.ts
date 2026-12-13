import fs from 'node:fs/promises'
import { createHash } from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { bundle } from './bundle.ts'
import { pull } from './pull.ts'
import { paths, readJson } from './registry.ts'
import type { Manifest } from './release.ts'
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
  await fs.writeFile(path.join(dir, 'metrics.json'), JSON.stringify({ [id]: { tag } }))
  await fs.writeFile(
    path.join(dir, 'status.json'),
    JSON.stringify({ generatedAt: tag, sources: {} }),
  )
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
  expect(await readJson(path.join(dir, 'metrics.json'))).toMatchObject({ [id]: { tag: 'A' } })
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
