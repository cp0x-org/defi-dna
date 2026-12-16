import { describe, expect, it } from 'vitest'
import { readValue } from './status.ts'
import type { StatusRule } from './types.ts'

const thirds: StatusRule = {
  rule: 'X scores 0 to 100; DeFi DNA reads the score in thirds.',
  match: '^(\\d+(?:\\.\\d+)?) · (?:high|low)$',
  bands: [
    { from: 0, reading: 'positive' },
    { from: 33, reading: 'neutral' },
    { from: 66, reading: 'negative' },
  ],
}

describe('readValue with score bands', () => {
  it('reads a score as the last band it reaches', () => {
    expect(readValue(thirds, '0 · low')).toBe('positive')
    expect(readValue(thirds, '32.9 · low')).toBe('positive')
    expect(readValue(thirds, '33 · low')).toBe('neutral')
    expect(readValue(thirds, '65.99 · high')).toBe('neutral')
    expect(readValue(thirds, '66 · high')).toBe('negative')
    expect(readValue(thirds, '100 · high')).toBe('negative')
  })

  it('gives no reading where the pattern finds no score or the score is below the first band', () => {
    expect(readValue(thirds, '48 · unknown')).toBeNull()
    expect(readValue(thirds, 'n/a')).toBeNull()
    expect(readValue(thirds, undefined)).toBeNull()
    expect(
      readValue({ ...thirds, bands: [{ from: 10, reading: 'positive' }] }, '5 · low'),
    ).toBeNull()
  })
})
