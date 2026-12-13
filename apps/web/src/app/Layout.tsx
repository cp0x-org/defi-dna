import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import type { IndexBundle } from '@defi-dna/data'
import { DAY, dateInfo, timeLabel } from '../shared/lib/view.ts'
import { useReleaseId } from '../data/useData.ts'
import { IconMark, IconTheme } from '../shared/ui/Icons.tsx'
import { ExternalLink } from '../shared/ui/UI.tsx'
import { NAV } from './routes.ts'

const REPO = 'https://github.com/cp0x-org/defi-dna'
const DATA_REPO = 'https://github.com/cp0x-org/defi-dna-data'

/** The refresh runs twice a day; a cut older than this means our collection has stopped. */
const STALE_AFTER = 2 * DAY

export const Layout = ({ index }: { index: IndexBundle | null }) => {
  const location = useLocation()
  const { data: release } = useReleaseId(index?.generatedAt)
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem('defi-dna-theme') !== 'light'
    } catch {
      return true
    }
  })

  useEffect(() => {
    document.documentElement.dataset['theme'] = dark ? 'dark' : 'light'
    try {
      localStorage.setItem('defi-dna-theme', dark ? 'dark' : 'light')
    } catch {
      /* Storage may be disabled. */
    }
  }, [dark])

  // A new page starts at the top; moving between the tabs of one protocol does not.
  const page = location.pathname.split('/').slice(0, 3).join('/')
  useEffect(() => {
    let target: HTMLElement | null = null
    try {
      target = location.hash
        ? document.getElementById(decodeURIComponent(location.hash.slice(1)))
        : null
    } catch {
      /* Ignore malformed fragments. */
    }
    if (target) {
      target.scrollIntoView({ block: 'start' })
      target.focus({ preventScroll: true })
    } else {
      window.scrollTo(0, 0)
    }
  }, [page, location.hash])

  // The cut is a fact about our collection, not about any feed; amber here means we are late.
  const stale = index != null && Date.now() - Date.parse(index.generatedAt) > STALE_AFTER

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <header className="site-header">
        <div className="site-header-inner">
          <Link to="/" className="brand" aria-label="defidna home">
            <IconMark />
            <span>defidna</span>
          </Link>
          <nav className="primary-nav" aria-label="Main navigation">
            {NAV.map((item) => (
              <NavLink key={item.to} to={item.to} end={'end' in item}>
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="header-tools">
            {index ? (
              <span
                className={`data-cut${stale ? ' stale' : ''}`}
                title={
                  stale
                    ? 'Our last collection is more than two days old; the values may be behind the feeds.'
                    : 'When we last collected the feeds'
                }
              >
                Data cut <span className="mono">{timeLabel(index.generatedAt)}</span>
              </span>
            ) : null}
            <button
              type="button"
              className="icon-button"
              onClick={() => setDark(!dark)}
              aria-label={`Switch to ${dark ? 'light' : 'dark'} theme`}
            >
              <IconTheme dark={dark} />
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" className="page-container" tabIndex={-1}>
        <Outlet />
      </main>

      <footer className="site-footer">
        <div className="footer-main">
          <Link to="/" className="brand small">
            <IconMark />
            <span>defidna</span>
          </Link>
          <span>Every verdict belongs to the feed that published it. No composite score.</span>
        </div>
        <div className="footer-links">
          {release ? <span title={release}>Release {release.slice(0, 12)}</span> : null}
          <button type="button" className="text-link" onClick={() => window.location.reload()}>
            Load latest release
          </button>
          <ExternalLink href={DATA_REPO}>Open data</ExternalLink>
          <ExternalLink href={`${REPO}/blob/main/CHARTER.md`}>Charter</ExternalLink>
          <ExternalLink href={REPO}>GitHub · AGPL-3.0</ExternalLink>
        </div>
        <div className="footer-note">
          {index ? `Data cut ${dateInfo(index.generatedAt).label}. ` : null}Individual assessment
          dates vary — always verify against the linked source before acting.
        </div>
      </footer>
    </div>
  )
}
