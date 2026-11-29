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
 * are not empty, `extra` holds only known shapes.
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
 * What the schema cannot say about a table: column keys are unique, and every
 * row holds only fields its columns name (or a URL field a column links to).
 * A typo in a key would otherwise draw an empty column and fail nowhere.
 * Runs on a cell the schema has already accepted.
 */
const tableProblem = (data: { blocks?: FeedBlock[] }): string | null => {
  for (const [index, block] of (data.blocks ?? []).entries()) {
    if (block.type !== 'table') continue
    const where = `output.blocks[${index}]`
    const keys = block.columns.map((column) => column.key)
    if (new Set(keys).size !== keys.length) return `${where}: column keys must be unique`
    const known = new Set([...keys, ...block.columns.flatMap(({ href }) => (href ? [href] : []))])
    for (const [row, fields] of block.rows.entries()) {
      const stray = Object.keys(fields).find((key) => !known.has(key))
      if (stray) return `${where}.rows[${row}]: "${stray}" is not a column of this table`
    }
  }
  return null
}

/** The first problems with a stored feed cell, or null when it is valid. */
export const validateFeedData = (data: unknown): string | null =>
  problem(feedData, data) ?? tableProblem(data as { blocks?: FeedBlock[] })

/** The first problems with a stored metric, or null when it is valid. */
export const validateMetricData = (data: unknown): string | null => problem(metricData, data)
