import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'

/** Browser and pipeline agree on the exact bytes and identity of every file. */
export type Manifest = { format: 1; id: string; files: Record<string, string> }

// Shared by publishing, pull and the browser, including HTTP previews.
export const digest = async (bytes: Uint8Array<ArrayBuffer>): Promise<string> =>
  bytesToHex(sha256(bytes))

export const manifestFor = async (files: Record<string, string>): Promise<Manifest> => {
  const pairs = Object.keys(files)
    .sort()
    .map((key) => [key, files[key]])
  const id = await digest(new TextEncoder().encode(JSON.stringify(pairs)))
  return { format: 1, id, files }
}

const fileName = /^(?:(?:index|metrics|status|changelog)|protocols\/[a-z0-9][a-z0-9._-]*)\.json$/i
const validHash = /^[a-f0-9]{64}$/

const validateManifest = async (input: unknown): Promise<Manifest> => {
  const value = input as Partial<Manifest> | null
  const files = value?.files
  if (
    !files ||
    typeof files !== 'object' ||
    Array.isArray(files) ||
    value?.format !== 1 ||
    !['index.json', 'metrics.json', 'changelog.json'].every((name) => Object.hasOwn(files, name)) ||
    Object.entries(files).some(
      ([key, hash]) => !fileName.test(key) || typeof hash !== 'string' || !validHash.test(hash),
    )
  ) {
    throw new Error('Invalid release manifest')
  }
  const names = Object.keys(files).map((name) => name.toLowerCase())
  if (new Set(names).size !== names.length)
    throw new Error('Ambiguous file names in release manifest')
  const checked = await manifestFor(files)
  if (checked.id !== value.id) throw new Error('Release manifest checksum mismatch')
  return checked
}

const request = (url: string) =>
  fetch(url, {
    headers: { accept: 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(60_000),
  })

export type Release = { id: string; read: (file: string) => Promise<string | null> }

const pinGitHub = async (root: string) => {
  const match =
    /^https:\/\/raw\.githubusercontent\.com\/([\w.-]+\/[\w.-]+)\/(?:(refs\/(?:heads|tags)\/))?([^/]+)\/(.*)$/.exec(
      root,
    )
  if (!match) throw new Error('Missing release manifest at ' + root)
  const [, repo, kind = '', name, dir] = match
  // Qualified ref names may contain slashes. Resolve prefixes in order.
  // Git does not allow a ref and a nested ref below it in one namespace.
  const tail = dir!.split('/').filter(Boolean)
  let ref = kind + decodeURIComponent(name!)
  let revision: Response
  for (;;) {
    if (
      !/^[\w./-]+$/.test(ref) ||
      ref.split('/').some((part) => !part || part === '..' || part === '.')
    )
      throw new Error('Invalid data reference')
    revision = await request(
      'https://api.github.com/repos/' + repo + '/commits/' + encodeURIComponent(ref),
    )
    if (revision.ok) break
    if (!kind || !tail.length || (revision.status !== 404 && revision.status !== 422))
      throw new Error('Cannot resolve the data release (' + revision.status + ')')
    ref += '/' + decodeURIComponent(tail.shift()!)
  }
  const commit = (await revision.json()) as { sha?: string }
  if (!commit.sha || !/^[a-f0-9]{40}$/.test(commit.sha)) throw new Error('Invalid release revision')
  return {
    sha: commit.sha,
    root:
      'https://raw.githubusercontent.com/' +
      repo +
      '/' +
      commit.sha +
      '/' +
      (tail.length ? tail.join('/') + '/' : ''),
  }
}

/** Only a missing manifest on a pinned GitHub revision permits plain files. */
export const openRelease = async (dataUrl: string): Promise<Release> => {
  let source = dataUrl.replace(/\/+$/, '') + '/'
  let response = await request(source + 'manifest.json')
  let legacyId: string | undefined
  if (response.status === 404) {
    const pinned = await pinGitHub(source)
    source = pinned.root
    response = await request(source + 'manifest.json')
    if (response.status === 404) legacyId = pinned.sha
  }
  if (!response.ok && !legacyId)
    throw new Error(response.status + ' while loading ' + source + 'manifest.json')
  const manifest = legacyId ? undefined : await validateManifest(await response.json())
  const id = manifest?.id ?? legacyId!
  return {
    id,
    async read(file) {
      if (!fileName.test(file)) throw new Error('Invalid file name for release ' + id)
      const expected = manifest?.files[file]
      if (manifest && !expected) return null
      const url = expected ? source + 'objects/' + expected + '.json' : source + file
      try {
        const res = await request(url)
        if (
          !manifest &&
          res.status === 404 &&
          (file.startsWith('protocols/') || file === 'status.json')
        )
          return null
        if (!res.ok) throw new Error(res.status + ' while loading ' + url)
        const bytes = new Uint8Array(await res.arrayBuffer())
        if (expected && (await digest(bytes)) !== expected)
          throw new Error('Checksum mismatch for ' + file)
        const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
        const value = JSON.parse(text) as { protocolId?: string }
        if (
          file.startsWith('protocols/') &&
          value?.protocolId !== file.slice('protocols/'.length, -'.json'.length)
        ) {
          throw new Error('Mismatched protocol record')
        }
        return text
      } catch (err) {
        throw new Error(
          'Release ' + id + ', ' + file + ': ' + (err instanceof Error ? err.message : String(err)),
          { cause: err },
        )
      }
    },
  }
}
