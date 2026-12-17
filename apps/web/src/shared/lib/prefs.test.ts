import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  readAssessmentView,
  readHiddenColumns,
  writeAssessmentView,
  writeHiddenColumns,
} from './prefs.ts'

/** The browser pieces prefs.ts touches, so a test can set a stored choice. */
const browser = (stored: Record<string, string>) => {
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored[key] ?? null,
    setItem: (key: string, value: string) => {
      stored[key] = value
    },
  })
  vi.stubGlobal('document', { cookie: '' })
}

describe('readHiddenColumns', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('hides Governance until the visitor has made a choice', () => {
    browser({})
    expect([...readHiddenColumns()]).toEqual(['governance'])
  })

  it('keeps a saved choice, including the choice to show everything', () => {
    const stored: Record<string, string> = {}
    browser(stored)
    writeHiddenColumns(new Set())
    expect([...readHiddenColumns()]).toEqual([])
    writeHiddenColumns(new Set(['tvl', 'incidents']))
    expect([...readHiddenColumns()]).toEqual(['tvl', 'incidents'])
  })

  it('drops a stored column that no longer exists', () => {
    browser({ 'defi-dna-hidden-columns': 'signals,updated,category' })
    expect([...readHiddenColumns()]).toEqual(['category'])
  })
})

describe('readAssessmentView', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('keeps per-feed columns until a layout is chosen', () => {
    browser({})
    expect(readAssessmentView()).toBe('columns')
  })

  it('keeps a saved layout and drops one this page no longer draws', () => {
    const stored: Record<string, string> = {}
    browser(stored)
    writeAssessmentView('bars')
    expect(readAssessmentView()).toBe('bars')
    stored['defi-dna-assessment-view'] = 'rings'
    expect(readAssessmentView()).toBe('columns')
  })
})
