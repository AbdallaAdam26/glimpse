import { useLayoutEffect, useRef } from 'react'
import type { SearchResults as Results } from './search'

type Props = {
  symbols: boolean
  results?: Results
  query: string
  index: number
  choose: (row: number) => void
}

function Preview({ preview, query }: { preview: string; query: string }) {
  const start = preview.indexOf(query)
  if (start < 0) return <code>{preview}</code>
  return <code>{preview.slice(0, start)}<mark>{query}</mark>{preview.slice(start + query.length)}</code>
}

export function SearchResults({ symbols, results, query, index, choose }: Props) {
  const list = useRef<HTMLUListElement>(null)
  useLayoutEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }, [results, index])

  return <ul ref={list} id="file-matches" hidden={!results?.matches.length} role="listbox" aria-label={symbols ? 'Matching declarations' : 'Matching lines'}>
    {results?.matches.map((match, i) =>
      <li key={i} role="option" id={'match-' + i} aria-selected={index === i}
        onMouseDown={event => event.preventDefault()} onClick={() => choose(i)}>
        {'name' in match && <div className="declaration">
          <Preview preview={match.name} query={query} /><span>{match.kind}</span>
        </div>}
        <div><bdi>{match.relativePath}</bdi><span>L{match.line} · Col {match.column}</span></div>
        {'preview' in match && <Preview preview={match.preview} query={query} />}
      </li>)}
  </ul>
}

export function resultSummary({ matches, truncated, skipped, unparsed, limited }: Results, symbols: boolean) {
  const count = matches.length
  const noun = symbols ? 'symbol' : 'matching line'
  const label = count ? count + ' ' + noun + (count === 1 ? '' : 's') : 'No matches'
  const partial = truncated || limited || (symbols && (skipped || unparsed))
  const omitted = skipped ? skipped + (skipped === 1 ? ' entry skipped' : ' entries skipped') : ''
  const invalid = unparsed ? unparsed + (unparsed === 1 ? ' file' : ' files') + ' could not be parsed' : ''
  return [label, partial && 'Partial results', limited && '100-result limit', omitted, invalid].filter(Boolean).join(' · ')
}
