import { useState } from 'react'
import type { BarsBlock, FeedBlock, TableBlock, TableCell, TableColumn } from '@defi-dna/data'
import { formatUsd } from '../../../shared/lib/view.ts'
import { Block, ExternalLink } from '../../../shared/ui/UI.tsx'
import { FactsExtra, FindingsExtra } from '../extra/FeedExtras.tsx'
import { TextExtra } from '../extra/TextExtra.tsx'

/** Rows shown before a long table folds. */
const ROWS_SHOWN = 10

/** A number's column is right-aligned; a column that holds any text is not. */
const isNumeric = (column: TableColumn, rows: TableBlock['rows']): boolean =>
  column.format === 'usd' ||
  (rows.some((row) => typeof row[column.key] === 'number') &&
    rows.every((row) => typeof row[column.key] !== 'string'))

const cellText = (column: TableColumn, value: TableCell | undefined): string => {
  if (value == null) return '—'
  if (typeof value === 'number')
    return column.format === 'usd' ? (formatUsd(value) ?? '—') : String(value)
  return value
}

/** Rows as the feed published them. Which fields a row holds was checked when it was stored. */
const TableView = ({ block }: { block: TableBlock }) => {
  const [all, setAll] = useState(false)
  const shown = all ? block.rows : block.rows.slice(0, ROWS_SHOWN)
  return (
    <Block>
      {block.title ? <h4 className="b-title">{block.title}</h4> : null}
      {block.note ? <p className="b-note">{block.note}</p> : null}
      <div className="tscroll">
        <table className="tbl">
          <thead>
            <tr>
              {block.columns.map((column) => (
                <th key={column.key} className={isNumeric(column, block.rows) ? 'num' : undefined}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row, index) => (
              <tr key={index}>
                {block.columns.map((column) => {
                  const text = cellText(column, row[column.key])
                  const href = column.href ? row[column.href] : null
                  return (
                    <td
                      key={column.key}
                      className={isNumeric(column, block.rows) ? 'num mono' : undefined}
                    >
                      {typeof href === 'string' && text !== '—' ? (
                        <ExternalLink href={href}>{text}</ExternalLink>
                      ) : (
                        text
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {block.rows.length > ROWS_SHOWN ? (
        <button className="text-btn b-more" type="button" onClick={() => setAll(!all)}>
          {all ? `Show the first ${ROWS_SHOWN}` : `Show all ${block.rows.length} rows`}
        </button>
      ) : null}
    </Block>
  )
}

/**
 * A distribution the feed publishes. Only the bar length comes from `value`,
 * drawn against the largest value in this block; the figure beside it is the
 * feed's own `display`. The bars are neutral: a colour here would have to be
 * the feed's own reading, and none is published for a share.
 */
const BarsView = ({ block }: { block: BarsBlock }) => {
  const [all, setAll] = useState(false)
  // The feed's own scale when it names one; else the largest bar of the whole
  // block, folded away or not.
  const max = block.max ?? block.items.reduce((largest, item) => Math.max(largest, item.value), 0)
  const shown = all ? block.items : block.items.slice(0, ROWS_SHOWN)
  return (
    <Block>
      {block.title ? <h4 className="b-title">{block.title}</h4> : null}
      <p className="b-note">{block.scale}</p>
      {block.note ? <p className="b-note">{block.note}</p> : null}
      <ul className="b-bars">
        {shown.map((item, index) => (
          <li key={`${item.label}-${index}`}>
            <span className="b-bar-label">
              {item.href ? <ExternalLink href={item.href}>{item.label}</ExternalLink> : item.label}
            </span>
            <span className="b-bar-track" aria-hidden="true">
              <i style={{ width: `${max > 0 ? (item.value / max) * 100 : 0}%` }} />
            </span>
            <b className="b-bar-value">{item.display}</b>
          </li>
        ))}
      </ul>
      {block.items.length > ROWS_SHOWN ? (
        <button className="text-btn b-more" type="button" onClick={() => setAll(!all)}>
          {all ? `Show the first ${ROWS_SHOWN}` : `Show all ${block.items.length} bars`}
        </button>
      ) : null}
    </Block>
  )
}

/** The feed's blocks in the order it gave them, each drawn by the component for its type. */
export const FeedBlocks = ({ blocks, feedName }: { blocks?: FeedBlock[]; feedName: string }) =>
  Array.isArray(blocks) && blocks.length > 0 ? (
    <>
      {blocks.map((block, index) => {
        switch (block.type) {
          case 'facts':
            return (
              <FactsExtra
                key={index}
                facts={block.items}
                feedName={feedName}
                title={block.title}
                note={block.note}
              />
            )
          case 'findings':
            return (
              <FindingsExtra
                key={index}
                findings={block.items}
                feedName={feedName}
                title={block.title}
                note={block.note}
              />
            )
          case 'text':
            return (
              <Block key={index}>
                <TextExtra text={block.paragraphs} title={block.title} />
              </Block>
            )
          case 'table':
            return <TableView key={index} block={block} />
          case 'bars':
            return <BarsView key={index} block={block} />
        }
      })}
    </>
  ) : null
