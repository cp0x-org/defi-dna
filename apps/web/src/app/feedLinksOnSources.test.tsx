import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { App } from './App.tsx'
import { feeds } from '../shared/lib/registry.ts'

const render = (path: string) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )

/** The part of the Risk feeds page that belongs to one feed: from its anchor to the next one. */
const feedSection = (html: string, id: string) => {
  const start = html.indexOf(`id="feed-${id}"`)
  if (start < 0) throw new Error(`no section for ${id}`)
  const next = html.slice(start + 1).search(/id="(feed-[a-z0-9-]+|contribute)"/)
  return next < 0 ? html.slice(start) : html.slice(start, start + 1 + next)
}

const CHECK = 'https://foreshock.tech/check?src=defidna'
const TITLE = 'Check your wallet against these readings'

describe('links a feed asks to show on its card', () => {
  const html = render('/sources')

  it('declares Foreshock’s wallet check in its feed.json', () => {
    const foreshock = feeds.find((feed) => feed.id === 'foreshock')
    expect(foreshock?.links).toEqual([{ url: CHECK, title: TITLE }])
  })

  it('draws the link as an icon after the website link, with its title only on hover', () => {
    const section = feedSection(html, 'foreshock')
    const actions = section.slice(section.indexOf('directory-actions'))
    expect(actions).toContain(`href="${CHECK}"`)
    expect(actions).toContain(`title="${TITLE}"`)
    expect(actions).toContain(`aria-label="${TITLE}"`)
    expect(actions.indexOf('https://foreshock.tech/categories')).toBeGreaterThan(0)
    expect(actions.indexOf('https://foreshock.tech/categories')).toBeLessThan(
      actions.indexOf(CHECK),
    )
    expect(section).not.toMatch(/>\s*Check your wallet/)
  })

  it('keeps the website link as it was', () => {
    const section = feedSection(html, 'foreshock')
    expect(section).toMatch(/href="https:\/\/foreshock\.tech\/categories"[^>]*>Website</)
  })

  it('shows the check on no other feed', () => {
    for (const feed of feeds.filter((feed) => feed.id !== 'foreshock')) {
      expect(feedSection(html, feed.id)).not.toContain('foreshock.tech/check')
    }
  })

  it('takes only https links that carry a title', () => {
    for (const feed of feeds) {
      for (const link of feed.links ?? []) {
        expect(link.url).toMatch(/^https:\/\//)
        expect(link.title.trim()).not.toBe('')
      }
    }
  })
})
