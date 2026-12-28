import { useLayoutEffect, useRef } from 'react'
import type { Match, Results } from './search'

type Props = {
  results?: Results
  query: string
  index: number
  choose: (match: Match) => void
}

function Preview({ preview, query }: { preview: string; query: string }) {
  const start = preview.indexOf(query)
  if (start < 0) return <code>{preview}</code>
  return <code>{preview.slice(0, start)}<mark>{query}</mark>{preview.slice(start + query.length)}</code>
}

export function SearchResults({ results, query, index, choose }: Props) {
  const list = useRef<HTMLUListElement>(null)
  useLayoutEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }, [results, index])

  return <ul ref={list} id="file-matches" hidden={!results?.matches.length} role="listbox" aria-label="Matching lines">
    {results?.matches.map((match, i) =>
      <li key={i} role="option" id={'match-' + i} aria-selected={index === i}
        onMouseDown={event => event.preventDefault()} onClick={() => choose(match)}>
        <div><bdi>{match.relativePath}</bdi><span>L{match.line} · Col {match.column}</span></div>
        <Preview preview={match.preview} query={query} />
      </li>)}
  </ul>
}

export function resultSummary({ matches, truncated, skipped }: Results) {
  const count = matches.length
  const label = count === 0 ? 'No matches' : count === 1 ? '1 matching line' : count + ' matching lines'
  const omitted = skipped ? skipped + (skipped === 1 ? ' entry skipped' : ' entries skipped') : ''
  return [label, truncated && 'Partial results', omitted].filter(Boolean).join(' · ')
}
