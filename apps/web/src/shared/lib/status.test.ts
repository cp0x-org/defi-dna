import type { FeedData } from '@defi-dna/data'
import { describe, expect, it } from 'vitest'
import { feeds } from './registry.ts'
import { detailToneOf, displayOf, toneFromIndex, toneOf, type Tone } from './status.ts'

const feed = (id: string) => {
  const found = feeds.find((candidate) => candidate.id === id)
  if (!found) throw new Error(`no feed ${id}`)
  return found
}
const ok = (value: string): FeedData => ({ status: 'ok', value, since: '2026-10-11T00:00:00Z' })
const read = (id: string, value: string): Tone => toneOf(feed(id), ok(value))

describe('toneOf', () => {
  it('reads a headline on the feed’s own published scale', () => {
    expect(read('defiscoring', '37 · red')).toBe('neg')
    expect(read('defiscoring', '62 · yellow')).toBe('neu')
    expect(read('defiscoring', '85 · green')).toBe('pos')
    expect(read('pigi', 'A 86.41/100')).toBe('pos')
    expect(read('pigi', 'B 83.64/100')).toBe('pos')
    expect(read('pigi', 'C 67.88/100')).toBe('neu')
    expect(read('pigi', 'D 50.16/100')).toBe('neg')
    expect(read('defisentinel', 'AAA · 97/100')).toBe('pos')
    expect(read('defisentinel', 'A · 78/100')).toBe('pos')
    expect(read('defisentinel', 'BBB · 66/100')).toBe('neu')
    expect(read('defisentinel', 'BB · 63/100')).toBe('neg')
    expect(read('defisentinel', 'C · 50/100')).toBe('neg')
  })

  it('reads Foreshock’s score in thirds: below 33, from 33, from 66', () => {
    expect(read('foreshock', '29.5 · Moderate')).toBe('pos')
    expect(read('foreshock', '32.9 · Moderate')).toBe('pos')
    expect(read('foreshock', '33 · Moderate')).toBe('neu')
    expect(read('foreshock', '40.8 · Moderate')).toBe('neu')
    expect(read('foreshock', '51.8 · Elevated')).toBe('neu')
    expect(read('foreshock', '65.9 · Elevated')).toBe('neu')
    expect(read('foreshock', '66 · Elevated')).toBe('neg')
  })

  it('leaves data neutral where the scale gives no reading, and never guesses', () => {
    expect(read('philidor', '46 vaults rated')).toBe('inf')
    expect(read('defiscan', '33 admins · $49.0M capital at risk')).toBe('inf')
    expect(read('defiscoring', '71 · purple')).toBe('inf')
    expect(read('foreshock', '48 · Low-signal')).toBe('inf')
    expect(read('pigi', '1 vaults rated')).toBe('inf')
    expect(read('defisentinel', '97/100')).toBe('inf')
  })

  it('keeps no data grey and our own failure apart', () => {
    expect(toneOf(feed('pigi'))).toBe('none')
    expect(toneOf(feed('pigi'), { status: 'none', since: '2026-10-11T00:00:00Z' })).toBe('none')
    expect(toneOf(feed('pigi'), { status: 'error', since: '2026-10-11T00:00:00Z' })).toBe('error')
  })
})

describe('displayOf', () => {
  it('words DeFi Scoring’s headline as a figure, the band left to the colour', () => {
    expect(displayOf(feed('defiscoring'), '43 · red')).toEqual({ label: 'Score', figure: '43' })
    expect(displayOf(feed('defiscoring'), '62.5 · yellow')).toEqual({
      label: 'Score',
      figure: '62.5',
    })
  })

  it('leaves a value as published when the feed declares nothing or it does not match', () => {
    expect(displayOf(feed('defiscoring'), '43')).toBeNull()
    expect(displayOf(feed('pigi'), 'C 67.35/100')).toBeNull()
    // Foreshock's colour is no longer its band, so the band word stays in the headline.
    expect(displayOf(feed('foreshock'), '40.8 · Moderate')).toBeNull()
    expect(displayOf(feed('defiscoring'), undefined)).toBeNull()
  })
})

describe('detailToneOf', () => {
  it('reads a slice grade on DeFiPunk’d’s own scale, tentative or not', () => {
    const punkd = feed('defipunkd')
    expect(detailToneOf(punkd, 'green')).toBe('pos')
    expect(detailToneOf(punkd, 'tentative green')).toBe('pos')
    expect(detailToneOf(punkd, 'tentative orange')).toBe('neu')
    expect(detailToneOf(punkd, 'tentative orange (3/3 models submitted)')).toBe('neu')
    expect(detailToneOf(punkd, 'tentative red')).toBe('neg')
  })

  it('reads the sentiment ETHBEAT publishes with each liquid staking cell', () => {
    const ethbeat = feed('ethbeat')
    expect(detailToneOf(ethbeat, 'Permissionless · gated by DSM 4/6 · good')).toBe('pos')
    expect(detailToneOf(ethbeat, 'Hybrid · no bond; CSM bonded · neutral')).toBe('neu')
    expect(detailToneOf(ethbeat, '5 of 9 · daily · ≤0.075% · warning')).toBe('neg')
    // The headline carries the six values and no sentiment: it stays uncoloured.
    expect(toneOf(ethbeat, ok('Minting: Permissionless · Oracle: 5 of 9'))).toBe('inf')
  })

  it('reads the CROPS rating ETHBEAT publishes with each property', () => {
    const crops = feed('ethbeat-crops')
    expect(detailToneOf(crops, 'good')).toBe('pos')
    // ETHBEAT's guide calls `warning` "Medium: the property mostly holds".
    expect(detailToneOf(crops, 'warning')).toBe('neu')
    expect(detailToneOf(crops, 'bad')).toBe('neg')
    // Not reviewed, or fully transparent for privacy: no rating, no colour.
    expect(detailToneOf(crops, 'neutral · fullyTransparent')).toBeNull()
    expect(toneOf(crops, ok('Censorship resistance: good · Open source: good'))).toBe('inf')
  })

  it('leaves an ungraded slice and a feed without a rule uncoloured', () => {
    expect(detailToneOf(feed('defipunkd'), 'unknown')).toBeNull()
    expect(detailToneOf(feed('defipunkd'), 'tentative unknown (2/3 models submitted)')).toBeNull()
    expect(detailToneOf(feed('pigi'), 'green')).toBeNull()
  })
})

describe('toneFromIndex', () => {
  it('reads the bundle’s copy, and treats an older index without readings as neutral', () => {
    const row = { feeds: { pigi: true, defiscan: true }, readings: { pigi: 'negative' as const } }
    expect(toneFromIndex(row, 'pigi')).toBe('neg')
    expect(toneFromIndex(row, 'defiscan')).toBe('inf')
    expect(toneFromIndex(row, 'philidor')).toBe('none')
    expect(toneFromIndex({ feeds: { pigi: true } }, 'pigi')).toBe('inf')
  })
})
