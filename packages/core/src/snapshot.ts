import fs from 'node:fs/promises'
import path from 'node:path'
import { dataPaths, optionalJson } from './registry.ts'
import { validateFeedData, validateMetricData } from './validate.ts'
import type { Change, IndexBundle, MetricsFile, ProtocolRecord, RunStatus } from './types.ts'

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function timestamp(value: unknown) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

function checkSources(sources: unknown) {
  if (!object(sources)) throw new Error('Invalid source status map')
  for (const [id, entry] of Object.entries(sources)) {
    if (
      !object(entry) ||
      (entry.lastRunAt !== undefined && !timestamp(entry.lastRunAt)) ||
      (entry.lastOkAt !== undefined && !timestamp(entry.lastOkAt)) ||
      (entry.note !== undefined && typeof entry.note !== 'string')
    )
      throw new Error('Invalid source status ' + id)
  }
}

export function namesById(ids: string[]) {
  const names = new Map<string, string>()
  for (const id of ids) {
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/i.test(id))
      throw new Error('Invalid protocol identifier')
    const key = id.toLowerCase()
    if (names.has(key)) throw new Error('Ambiguous protocol identifier ' + id)
    names.set(key, id)
  }
  return names
}

export async function storedNames(dir: string) {
  const files = await fs
    .readdir(dir, { withFileTypes: true })
    .catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return []
      throw error
    })
  const names: string[] = []
  for (const entry of files) {
    if (!entry.name.endsWith('.json')) continue
    if (!entry.isFile()) throw new Error('Expected a protocol file ' + entry.name)
    names.push(entry.name.slice(0, -5))
  }
  return namesById(names)
}

// An ID may change case when the registry changes. Require the stored
// ID to match the actual directory entry before carrying the record over.
export async function readRecord(
  id: string,
  dir: string = dataPaths().records,
  names?: Map<string, string>,
): Promise<ProtocolRecord | null> {
  const stored = (names ?? (await storedNames(dir))).get(id.toLowerCase())
  if (!stored) return null
  const record = await optionalJson<ProtocolRecord>(path.join(dir, stored + '.json'))
  if (
    !record ||
    record.protocolId !== stored ||
    !object(record.feeds) ||
    Object.values(record.feeds).some((value) => validateFeedData(value) !== null)
  ) {
    throw new Error('Invalid protocol record ' + id)
  }
  return stored === id ? record : { ...record, protocolId: id }
}

export function checkedIndex(index: IndexBundle) {
  if (!object(index) || !timestamp(index.generatedAt) || !Array.isArray(index.rows))
    throw new Error('Invalid publication index')
  if (index.sources !== undefined) checkSources(index.sources)
  for (const row of index.rows) {
    if (
      !object(row) ||
      !object(row.feeds) ||
      Object.values(row.feeds).some((v) => typeof v !== 'boolean') ||
      (row.errors !== undefined && !Array.isArray(row.errors))
    )
      throw new Error('Invalid publication row')
  }
  namesById(index.rows.map((row) => row.id))
  return index
}

export async function readSnapshot(dir: string, ids: string[]) {
  const data = dataPaths(dir)
  const requested = namesById(ids)
  const [names, status, metrics, changes] = await Promise.all([
    storedNames(data.records),
    optionalJson<RunStatus>(data.status),
    optionalJson<MetricsFile>(data.metricsData),
    optionalJson<Change[]>(data.changelog),
  ])
  if (status !== undefined) {
    if (!object(status) || !timestamp(status.generatedAt))
      throw new Error('Invalid collection status')
    checkSources(status.sources)
  }
  const previous = status ? undefined : await optionalJson<IndexBundle>(data.index)
  if (previous !== undefined) checkedIndex(previous)
  if (
    changes !== undefined &&
    (!Array.isArray(changes) ||
      changes.some(
        (change) =>
          !object(change) ||
          !timestamp(change.ts) ||
          typeof change.protocolId !== 'string' ||
          typeof change.feedId !== 'string' ||
          typeof change.protocolName !== 'string' ||
          (change.from !== null && typeof change.from !== 'string') ||
          (change.to !== null && typeof change.to !== 'string'),
      ))
  )
    throw new Error('Invalid change log')

  if (metrics !== undefined && !object(metrics)) throw new Error('Invalid metric table')
  namesById(Object.keys(metrics ?? {}))
  const measured: MetricsFile = {}
  for (const [id, values] of Object.entries(metrics ?? {})) {
    if (
      !object(values) ||
      Object.values(values).some((value) => validateMetricData(value) !== null)
    )
      throw new Error('Invalid metrics for ' + id)
    // Preserve byte order when validating a release without recollecting it.
    measured[requested.get(id.toLowerCase()) ?? id] = values
  }
  const records = new Map<string, ProtocolRecord>()
  for (const id of ids) {
    const row = await readRecord(id, data.records, names)
    if (row) records.set(id, row)
  }
  return { names, records, metrics: measured, status, previous, changes: changes ?? [] }
}
