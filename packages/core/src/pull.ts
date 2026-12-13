import fs from 'node:fs/promises'
import path from 'node:path'
import { dataPaths, paths, readJson } from './registry.ts'
import { openRelease } from './release.ts'
import type { Protocol, IndexBundle } from './types.ts'

/**
 * Download the published data into data/. `bundle()` then copies it to the web
 * app, rebuilding the index against the local registry — so a feed or protocol
 * added here but not yet published still gets its row and column.
 *
 * Generated data is never committed to this repository: the refresh workflow
 * publishes it to the data repository named in `configs/config.json`, and the
 * deployed site reads it from there. This makes a local copy of it, so the
 * local site — and a local `collect`, which carries previous values forward —
 * start from what is published. Local generated files are replaced.
 */
export async function pull(
  options: { dataDir?: string } = {},
): Promise<{ source: string; records: number }> {
  const data = dataPaths(options.dataDir)
  const { dataUrl } = await readJson<{ dataUrl?: string }>(paths.config)
  if (!dataUrl) throw new Error(`${paths.config} names no dataUrl`)
  const source = dataUrl.replace(/\/+$/, '')
  const { protocols } = await readJson<{ protocols: Protocol[] }>(paths.protocols)

  // Verify the complete selected release before replacing any collector inputs.
  // The web directory retains immutable objects for tabs using older manifests.
  const release = await openRelease(source)
  const required = async (file: string) => {
    const body = await release.read(file)
    if (!body) throw new Error('Missing ' + file + ' from release ' + release.id)
    return body
  }
  const rawIndex = await required('index.json')
  const index = JSON.parse(rawIndex) as IndexBundle
  const [changelog, metrics, status] = await Promise.all([
    required('changelog.json'),
    required('metrics.json'),
    release.read('status.json'),
  ])
  if (
    !status &&
    (typeof index.generatedAt !== 'string' || !Number.isFinite(Date.parse(index.generatedAt)))
  ) {
    throw new Error('Missing collection time in release ' + release.id)
  }
  const records = await Promise.all(
    protocols.map(async ({ id }) => {
      const body = await release.read('protocols/' + id + '.json')
      const row = index.rows.find((r) => r.id === id)
      if (!body && row && (Object.values(row.feeds).some(Boolean) || row.errors?.length)) {
        throw new Error('Missing published record ' + id + ' from release ' + release.id)
      }
      return { id, body }
    }),
  )
  await fs.mkdir(data.dir, { recursive: true })
  const stage = await fs.mkdtemp(path.join(data.dir, '.pull-'))
  const incoming = dataPaths(stage)
  let written = 0
  try {
    await fs.mkdir(incoming.records)
    for (const { id, body } of records) {
      if (body == null) continue
      await fs.writeFile(path.join(incoming.records, id + '.json'), body, 'utf8')
      written++
    }
    await fs.writeFile(incoming.index, rawIndex, 'utf8')
    await fs.writeFile(incoming.changelog, changelog, 'utf8')
    await fs.writeFile(incoming.metricsData, metrics, 'utf8')
    if (status) await fs.writeFile(incoming.status, status, 'utf8')
    await fs.rm(data.records, { recursive: true, force: true })
    await fs.rename(incoming.records, data.records)
    await fs.rename(incoming.index, data.index)
    await fs.rename(incoming.changelog, data.changelog)
    await fs.rename(incoming.metricsData, data.metricsData)
    if (status) await fs.rename(incoming.status, data.status)
    else await fs.rm(data.status, { force: true })
  } finally {
    await fs.rm(stage, { recursive: true, force: true })
  }
  return { source: source + '@' + release.id, records: written }
}
