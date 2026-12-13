import { readFileSync } from 'node:fs'
import path from 'node:path'
import Ajv, { type ValidateFunction } from 'ajv'
import { paths } from './registry.ts'
import type { FeedBlock } from './types.ts'

/**
 * The JSON Schema in schemas/ is the contract contributors read; this makes it
 * bite. The runner validates what an adapter returns before storing it, and
 * invalid output counts as a failed read: the previous value is kept and the
 * run reports the problem. TypeScript catches most shape errors at compile
 * time; the schema adds what types cannot say — `ok` needs a `url`, strings
 * are not empty, `blocks` holds only known shapes.
 */
const record = JSON.parse(
  readFileSync(path.join(paths.root, 'schemas', 'protocol-record.schema.json'), 'utf8'),
) as { $id: string }

const ajv = new Ajv({ allErrors: true })
ajv.addSchema(record)

const feedData = ajv.compile({ $ref: `${record.$id}#/definitions/feedData` })
const metricData = ajv.compile({ $ref: `${record.$id}#/definitions/metricData` })

const problem = (check: ValidateFunction, data: unknown): string | null =>
  check(data) ? null : ajv.errorsText(check.errors, { dataVar: 'output', separator: '; ' })

/**
 * What the schema cannot say about a block. A table: column keys are unique,
 * and every row holds only fields its columns name (or a URL field a column
 * links to); a typo in a key would otherwise draw an empty column and fail
 * nowhere. Bars: no bar is longer than the scale it is drawn against. Runs on a
 * cell the schema has already accepted.
 */
const blockProblem = (data: { blocks?: FeedBlock[] }): string | null => {
  for (const [index, block] of (data.blocks ?? []).entries()) {
    const where = `output.blocks[${index}]`
    if (block.type === 'bars' && block.max != null) {
      const over = block.items.findIndex((item) => item.value > (block.max as number))
      if (over >= 0) return `${where}.items[${over}]: value is above the block's max`
    }
    if (block.type !== 'table') continue
    const keys = block.columns.map((column) => column.key)
    if (new Set(keys).size !== keys.length) return `${where}: column keys must be unique`
    const known = new Set([...keys, ...block.columns.flatMap(({ href }) => (href ? [href] : []))])
    for (const [row, fields] of block.rows.entries()) {
      const stray = Object.keys(fields).find((key) => !known.has(key))
      if (stray) return `${where}.rows[${row}]: "${stray}" is not a column of this table`
    }
    for (const column of block.columns) {
      if (column.max == null) continue
      if (column.format !== 'bar') return `${where}: "${column.key}" has a max but is not a bar`
      const over = block.rows.findIndex((fields) => {
        const value = fields[column.key]
        return typeof value === 'number' && value > (column.max as number)
      })
      if (over >= 0) return `${where}.rows[${over}]: "${column.key}" is above the column's max`
    }
  }
  return null
}

// These timestamps belong to the collector. Providers may use their own
// vocabulary for updatedAt.
export function timestamp(value: unknown) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

/** The first problems with a stored feed cell, or null when it is valid. */
export const validateFeedData = (data: unknown): string | null =>
  problem(feedData, data) ??
  (timestamp((data as { since: unknown }).since)
    ? blockProblem(data as { blocks?: FeedBlock[] })
    : 'Invalid since timestamp')

/** The first problems with a stored metric, or null when it is valid. */
export const validateMetricData = (data: unknown): string | null =>
  problem(metricData, data) ??
  (timestamp((data as { fetchedAt: unknown }).fetchedAt) ? null : 'Invalid fetchedAt timestamp')
