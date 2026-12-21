import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import type { Feed, Protocol } from '../../packages/core/src/types.ts'
import { llmsIndex, renderCatalogHtml, type Catalog } from '../../packages/core/src/llms.ts'

/**
 * Builds the site's feed and protocol lists from the registry, so they cannot
 * go stale as feeds are added.
 *
 * Fills the markers in index.html (meta descriptions, JSON-LD and the static
 * snapshot for crawlers) and emits /llms.txt. The dev server also answers
 * /llms.txt, and /llms-full.txt when a local `npm run pull` or bundle wrote it;
 * in production llms-full.txt comes from the data repository.
 */

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const FULL = join(ROOT, 'apps', 'web', 'public', 'data', 'llms-full.txt')
const TEXT = 'text/plain; charset=utf-8'

const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T

/** Every enabled feed in adapters/feeds, by directory name, and every protocol in the registry. */
const readCatalog = (): Catalog => {
  const dir = join(ROOT, 'adapters', 'feeds')
  const feeds = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
    .map((entry) => entry.name)
    .sort()
    .map((name) => readJson<Feed>(join(dir, name, 'feed.json')))
    .filter((feed) => feed.enabled === true)
  const { protocols } = readJson<{ protocols: Protocol[] }>(
    join(ROOT, 'registry', 'protocols.json'),
  )
  return { feeds, protocols }
}

export function llms(): Plugin {
  const catalog = readCatalog()
  return {
    name: 'defi-dna:llms',
    transformIndexHtml: { order: 'pre', handler: (html) => renderCatalogHtml(html, catalog) },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        // Re-read on every request so registry edits show up without a restart.
        Object.assign(catalog, readCatalog())
        if (req.method !== 'GET') return next()
        const path = (req.url ?? '').split('?')[0]
        if (path === '/llms.txt') {
          res.writeHead(200, { 'Content-Type': TEXT }).end(llmsIndex(catalog))
          return
        }
        if (path === '/llms-full.txt' && existsSync(FULL)) {
          res.writeHead(200, { 'Content-Type': TEXT }).end(readFileSync(FULL))
          return
        }
        next()
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'llms.txt', source: llmsIndex(catalog) })
    },
  }
}
