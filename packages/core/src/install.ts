import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

export interface SnapshotFile {
  file: string
  // A missing body retires an obsolete generated name.
  body?: string
  previous?: string
}

export function recordFile(
  dir: string,
  names: Map<string, string>,
  id: string,
  body: string,
): SnapshotFile {
  const existing = names.get(id.toLowerCase()) ?? id
  return { file: path.join(dir, id + '.json'), previous: path.join(dir, existing + '.json'), body }
}

export function obsoleteRecords(
  dir: string,
  names: Map<string, string>,
  keep: string[],
): SnapshotFile[] {
  const active = new Set(keep.map((id) => id.toLowerCase()))
  return [...names]
    .filter(([key]) => !active.has(key))
    .map(([, name]) => ({ file: path.join(dir, name + '.json') }))
}

export const asJson = (value: unknown) => JSON.stringify(value, null, 2) + '\n'

// Cleanup must neither turn a commit into a reported failure nor obscure
// an installation error. Leave the artifact for inspection on failure.
export async function cleanStaging(file: string, recursive = false) {
  try {
    await fs.rm(file, { force: true, recursive })
  } catch (error) {
    console.warn('Could not remove temporary snapshot artifact', file, error)
  }
}

// Stage all bytes before replacing an input. Keep the old files until every
// rename succeeds. Only generated files participate, never their parent
// directory or unrelated files. The manifest is installed after its objects.
export async function installSnapshot(files: SnapshotFile[]) {
  const writes = files.map(({ file, body, previous = file }) => {
    const stem = path.join(path.dirname(file), '.release-' + randomUUID())
    return {
      file,
      body,
      previous,
      incoming: stem + '.tmp',
      saved: stem + '.bak',
      existed: false,
      installed: false,
      backedUp: false,
    }
  })
  let committed = false
  try {
    for (const item of writes) {
      await fs.mkdir(path.dirname(item.file), { recursive: true })
      const existing = await fs.lstat(item.previous).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return undefined
        throw error
      })
      if (existing && !existing.isFile())
        throw new Error('Expected a regular file ' + item.previous)
      item.existed = !!existing
      if (item.body !== undefined)
        await fs.writeFile(item.incoming, item.body, { encoding: 'utf8', flag: 'wx' })
    }
    for (const item of writes) {
      if (item.existed) {
        // Remove the old spelling first only for renames or removals.
        // Otherwise leave the existing file in place until atomic replacement.
        if (item.file !== item.previous || item.body === undefined)
          await fs.rename(item.previous, item.saved)
        else await fs.link(item.previous, item.saved)
        item.backedUp = true
      }
      if (item.body !== undefined) {
        await fs.rename(item.incoming, item.file)
        item.installed = true
      }
    }
    committed = true
  } catch (error) {
    const failures: unknown[] = []
    for (const item of [...writes].reverse()) {
      try {
        if (item.installed && (!item.backedUp || item.file !== item.previous))
          await fs.unlink(item.file)
        if (item.backedUp) {
          if (!item.installed && item.body !== undefined && item.file === item.previous)
            await fs.unlink(item.saved)
          else await fs.rename(item.saved, item.previous)
        }
      } catch (rollbackError) {
        failures.push(rollbackError)
      }
    }
    if (failures.length)
      throw new AggregateError(
        [error, ...failures],
        'Snapshot rollback incomplete. Retain the backup files.',
        { cause: error },
      )
    throw error
  } finally {
    for (const item of writes) {
      if (item.body !== undefined && !item.installed) await cleanStaging(item.incoming)
      if (committed && item.backedUp) await cleanStaging(item.saved)
    }
  }
}
