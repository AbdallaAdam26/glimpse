import { useLayoutEffect, useRef } from 'react'
import type { SearchReport } from './search'

type Props = {
  symbols: boolean
  ignoreCase?: boolean
  wholeWord?: boolean
  results?: SearchReport
  query: string
  index: number
  choose: (row: number) => void
}

function previewOffset(text: string, query: string, wordColumn?: number) {
  let start = text.indexOf(query)
  if (!wordColumn || !query || start === text.lastIndexOf(query)) return start
  const word = /[\p{L}\p{M}\p{N}\p{Pc}$\u200C\u200D]/u
  while (start >= 0 && start < wordColumn) {
    const before = Array.from(text.slice(Math.max(0, start - 2), start)).at(-1)
    const after = text.codePointAt(start + query.length)
    if ((start || wordColumn === 1) && !word.test(before ?? '') &&
        (after === undefined || !word.test(String.fromCodePoint(after)))) return start
    start = text.indexOf(query, start + 1)
  }
  return -1
}

function Preview({ preview, query, wordColumn }: { preview: string; query: string; wordColumn?: number }) {
  const start = previewOffset(preview, query, wordColumn)
  if (start < 0) return <code>{preview}</code>
  return <code>{preview.slice(0, start)}<mark>{query}</mark>{preview.slice(start + query.length)}</code>
}

export function SearchResults({ symbols, ignoreCase, wholeWord, results, query, index, choose }: Props) {
  const folded = symbols && ignoreCase && results ? new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu') : undefined
  const list = useRef<HTMLUListElement>(null)
  useLayoutEffect(() => {
    const container = list.current
    const row = container?.children[index]
    if (!container || !row) return
    const reveal = () => {
      const clipped = row.getBoundingClientRect().height > container.clientHeight
      const target = clipped ? row.querySelector('mark') ?? row : row
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(container)
    observer.observe(row)
    return () => observer.disconnect()
  }, [results, index])

  return <ul ref={list} id="file-matches" hidden={!results?.matches.length} role="listbox" aria-label={symbols ? 'Matching declarations' : 'Matching lines'}>
    {results?.matches.map((match, i) =>
      <li key={i} role="option" id={'match-' + i} aria-selected={index === i}
        onMouseDown={event => event.preventDefault()} onClick={() => choose(i)}>
        {'name' in match && <div className="declaration">
          <Preview preview={match.name} query={folded?.exec(match.name)?.[0] ?? query} /><span>{match.kind}</span>
        </div>}
        <div><bdi>{match.relativePath}</bdi><span>L{match.line} · Col {match.column}</span></div>
        {'preview' in match && <Preview preview={match.preview} query={match.matched ?? query} wordColumn={wholeWord ? match.column : undefined} />}
      </li>)}
  </ul>
}

export function resultSummary({ matches, truncated, skipped, unparsed, limited }: SearchReport, symbols: boolean) {
  const count = matches.length
  const noun = symbols ? 'symbol' : 'matching line'
  const label = count ? count + ' ' + noun + (count === 1 ? '' : 's') : 'No matches'
  const partial = truncated || limited || (symbols && (skipped || unparsed))
  const omitted = skipped ? skipped + (skipped === 1 ? ' entry skipped' : ' entries skipped') : ''
  const invalid = unparsed ? unparsed + (unparsed === 1 ? ' file' : ' files') + ' could not be parsed' : ''
  return [label, partial && 'Partial results', limited && '100-result limit', omitted, invalid].filter(Boolean).join(' · ')
}
