/** Browser and pipeline agree on the exact bytes and identity of every file. */
export type Manifest = { format: 1; id: string; files: Record<string, string> }

export const digest = async (bytes: Uint8Array<ArrayBuffer>): Promise<string> => {
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
}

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

/** Only a missing manifest on a GitHub data branch permits the legacy path.
 * Resolve the branch once. Never fall back to a different release on a file error. */
export const openRelease = async (dataUrl: string): Promise<Release> => {
  const root = dataUrl.replace(/\/+$/, '') + '/'
  const manifestUrl = root + 'manifest.json'
  const response = await request(manifestUrl)
  let source = root
  let manifest: Manifest | undefined
  let id: string
  if (response.status === 404) {
    const match =
      /^https:\/\/raw\.githubusercontent\.com\/([\w.-]+\/[\w.-]+)\/([\w.-]+)\/(.*)$/.exec(root)
    if (!match) throw new Error('Missing release manifest at ' + manifestUrl)
    const [, repo, ref, dir] = match
    const revision = await request('https://api.github.com/repos/' + repo + '/commits/' + ref)
    if (!revision.ok) throw new Error('Cannot resolve the data release (' + revision.status + ')')
    const commit = (await revision.json()) as { sha?: string }
    if (!commit.sha || !/^[a-f0-9]{40}$/.test(commit.sha))
      throw new Error('Invalid release revision')
    id = commit.sha
    source = 'https://raw.githubusercontent.com/' + repo + '/' + id + '/' + dir
  } else {
    if (!response.ok) throw new Error(response.status + ' while loading ' + manifestUrl)
    manifest = await validateManifest(await response.json())
    id = manifest.id
  }
  return {
    id,
    async read(file) {
      if (!fileName.test(file)) throw new Error('Invalid file name for release ' + id)
      const expected = manifest?.files[file]
      if (manifest && !expected) return null
      const url = expected ? source + 'objects/' + expected + '.json' : source + file
      try {
        const res = await request(url)
        if (!manifest && res.status === 404 && file.startsWith('protocols/')) return null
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
