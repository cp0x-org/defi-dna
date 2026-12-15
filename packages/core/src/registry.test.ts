import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { ASSESSED_OBJECTS, type Feed, type Protocol } from './types.ts'
import { listAdapters, normalizeMapping, paths, readJson, readMapping } from './registry.ts'
import { checkStatusRule } from './status.ts'

describe('normalizeMapping', () => {
  it('turns strings into lists and skips comment keys', () => {
    expect(normalizeMapping({ _comment: 'x', a: 'one', b: ['two', 'three'] })).toEqual({
      a: ['one'],
      b: ['two', 'three'],
    })
  })

  it('rejects ids the registry does not know and empty values', () => {
    const known = new Set(['a'])
    expect(() => normalizeMapping({ typo: 'one' }, known)).toThrow('not a protocol id')
    expect(() => normalizeMapping({ a: '' }, known)).toThrow('non-empty')
    expect(() => normalizeMapping({ a: [] }, known)).toThrow('non-empty')
    expect(() => normalizeMapping({ a: 42 }, known)).toThrow('non-empty')
  })
})

/**
 * The hand-maintained files, checked in CI so a typo fails the pull request
 * rather than the scheduled refresh: every mapping key is a registry protocol,
 * every feed declares what it assesses.
 */
describe('adapter folders', () => {
  it('map only protocols from the registry', async () => {
    const { protocols } = await readJson<{ protocols: Protocol[] }>(paths.protocols)
    const known = new Set(protocols.map((protocol) => protocol.id))
    for (const group of [paths.feeds, paths.metrics]) {
      for (const id of await listAdapters(group)) {
        await expect(readMapping(path.join(group, id), known)).resolves.toBeTypeOf('object')
      }
    }
  })

  it('the template lists every registry protocol, so a new feed never guesses an id', async () => {
    const { protocols } = await readJson<{ protocols: Protocol[] }>(paths.protocols)
    const template = await readJson<Record<string, unknown>>(
      path.join(paths.feeds, '_template', 'mapping.json'),
    )
    const listed = Object.keys(template).filter((key) => !key.startsWith('_'))
    expect([...listed].sort()).toEqual(protocols.map((protocol) => protocol.id).sort())
    for (const id of listed) expect(template[`_${id}`], `comment for ${id}`).toBeTypeOf('string')
  })

  it('declare a known assessed object in feed.json', async () => {
    for (const id of await listAdapters(paths.feeds)) {
      const feed = await readJson<Feed>(path.join(paths.feeds, id, 'feed.json'))
      expect(feed.id).toBe(id)
      expect(ASSESSED_OBJECTS).toContain(feed.assesses)
    }
  })
})

describe('status rules', () => {
  it('every feed.json rule can be applied', async () => {
    for (const id of await listAdapters(paths.feeds)) {
      const feed = await readJson<Feed>(path.join(paths.feeds, id, 'feed.json'))
      if (feed.status) expect(() => checkStatusRule(id, feed.status!)).not.toThrow()
      if (feed.detailStatus) {
        expect(() => checkStatusRule(id, feed.detailStatus!, 'detailStatus')).not.toThrow()
      }
    }
  })

  it('rejects a rule with no sentence, a broken pattern or a reading of our own', () => {
    const rule = { rule: 'X grades A to C.', match: '^([A-C])', values: { a: 'positive' } } as const
    expect(() => checkStatusRule('x', { ...rule, rule: ' ' })).toThrow('rule')
    expect(() => checkStatusRule('x', { ...rule, match: '([' })).toThrow('regular expression')
    expect(() => checkStatusRule('x', { ...rule, values: {} })).toThrow('empty')
    expect(() => checkStatusRule('x', { ...rule, values: { A: 'positive' } })).toThrow('lower-case')
    expect(() => checkStatusRule('x', { ...rule, values: { a: 'safe' as 'positive' } })).toThrow(
      'must read as',
    )
  })

  it('takes score bands that rise, and rejects missing, empty, unordered or unreadable ones', () => {
    const rule = { rule: 'X scores 0 to 100.', match: '^(\\d+)' } as const
    const bands = [
      { from: 0, reading: 'positive' },
      { from: 33, reading: 'neutral' },
      { from: 66, reading: 'negative' },
    ] as const
    expect(() => checkStatusRule('x', { ...rule, bands: [...bands] })).not.toThrow()
    expect(() => checkStatusRule('x', rule)).toThrow('either')
    expect(() =>
      checkStatusRule('x', { ...rule, bands: [...bands], values: { a: 'positive' } }),
    ).toThrow('either')
    expect(() => checkStatusRule('x', { ...rule, bands: [] })).toThrow('empty')
    expect(() => checkStatusRule('x', { ...rule, bands: [bands[1], bands[0]] })).toThrow('rise')
    expect(() =>
      checkStatusRule('x', { ...rule, bands: [{ from: Number.NaN, reading: 'positive' }] }),
    ).toThrow('number')
    expect(() =>
      checkStatusRule('x', { ...rule, bands: [{ from: 0, reading: 'safe' as 'positive' }] }),
    ).toThrow('must read as')
  })

  it('rejects a display wording with no label or a broken pattern', () => {
    const rule = { rule: 'X grades A to C.', match: '^([A-C])', values: { a: 'positive' } } as const
    expect(() =>
      checkStatusRule('x', { ...rule, display: { label: 'Score', match: '^(\\d+)' } }),
    ).not.toThrow()
    expect(() =>
      checkStatusRule('x', { ...rule, display: { label: ' ', match: '^(\\d+)' } }),
    ).toThrow('label')
    expect(() =>
      checkStatusRule('x', { ...rule, display: { label: 'Score', match: '([' } }),
    ).toThrow('display.match')
  })
})
