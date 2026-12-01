import React from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { configureDataClient } from '@defi-dna/data'
import { App } from './app/App.tsx'
// Load order is the cascade: tokens, kit, the page sheets, the shared
// rules, then the reading pages.
import './styles/tokens.css'
import './styles/kit.css'
import './features/dashboard/dashboard.css'
import './features/protocol/protocol.css'
import './styles/base.css'
import './features/reading/reading.css'

/**
 * History (path) routing: clean URLs like `/protocol/aave-v3`. The host must
 * serve `index.html` for unknown paths (nginx `try_files`, GitHub Pages
 * `404.html`). Relative `./` bases for IPFS gateways without rewrites are no
 * longer supported for deep links.
 *
 * config.json says where the generated data is read from, at runtime.
 */
configureDataClient({ configUrl: `${import.meta.env.BASE_URL}config.json` })

// Old bookmarks used HashRouter (`/#/protocol/…`). Move them onto the path
// once, before React mounts, so the first paint already matches.
;(() => {
  const { hash, pathname, search } = window.location
  if (!hash.startsWith('#/')) return
  const base = pathname.replace(/\/index\.html$/, '').replace(/\/$/, '')
  window.history.replaceState(null, '', `${base}${hash.slice(1)}${search}`)
})()

const basename = import.meta.env.BASE_URL.replace(/\/$/, '')

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter basename={basename || undefined}>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
)
