import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { pickFolder, type Location } from '../folders/pickFolder'
import { FileIcon } from '../navigation/FileIcon'
import { MatchOptions } from './MatchOptions'
import { SearchResults, resultSummary } from './SearchResults'
import { useWorkspaceSearch } from './useWorkspaceSearch'
import type { OpenMatch } from './search'
import './search.css'

type Props = {
  symbols: boolean
  location?: Location
  navigate: (location: Location) => void
  openMatch: OpenMatch
  close: () => void
}

export function FindInFiles({ symbols, location, navigate, openMatch, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [opening, setOpening] = useState(false)
  const id = location?.id
  const {
    query, edit, path, kind, changeKind, options, toggle, submit, results, error, setError, pending, index, selectMatch,
  } = useWorkspaceSearch(id, symbols)
  const count = results?.matches.length ?? 0
  const choosing = !id && !error
  const locked = opening || choosing

  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])

  useLayoutEffect(() => {
    if (!locked) input.current?.focus()
  }, [locked])

  useEffect(() => {
    if (id) return
    let active = true
    pickFolder().then(root => {
      if (!active) return
      if (root) navigate(root)
      else close()
    }, reason => {
      if (active) setError('Couldn’t choose a folder. ' + String(reason))
    })
    return () => { active = false }
  }, [id])

  async function choose(row: number) {
    const match = results?.matches[row]
    if (!id || locked || !match) return
    selectMatch(row)
    setOpening(true)
    setError('')
    try {
      const opened = 'name' in match ? openMatch(id, match, match.name)
        : openMatch(id, match, match.matched ?? query, options.wholeWord)
      if (typeof opened === 'boolean' ? opened : await opened) close()
    } catch (reason) {
      setError('Couldn’t open this match. ' + String(reason))
    } finally {
      setOpening(false)
    }
  }

  function search() {
    input.current?.focus()
    void submit()
  }

  function keydown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.altKey || event.metaKey) return
    if (event.key === 'Enter') {
      event.preventDefault()
      if (locked || event.repeat) return
      if (results?.matches[index]) void choose(index)
      else void submit()
    } else if (count && !locked && (event.key === 'PageDown' || event.key === 'PageUp')) {
      event.preventDefault()
      selectMatch(Math.max(0, Math.min(count - 1, index + (event.key === 'PageDown' ? 10 : -10))))
    } else if (count && !locked && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      selectMatch((index + (event.key === 'ArrowDown' ? 1 : -1) + count) % count)
    }
  }

  const status = choosing ? 'Choosing folder…' : opening ? 'Opening…' : pending ? 'Searching…'
    : results ? resultSummary(results, symbols) : ''

  return <dialog className="picker file-search" ref={dialog} aria-labelledby="search-title"
    onCancel={event => { event.preventDefault(); if (!locked) close() }}>
    <div className="picker-heading">
      <h2 id="search-title">{symbols ? 'Find Workspace Symbols' : 'Find in Files'}</h2>
      <button disabled={locked} onClick={close} aria-label="Close search" title="Close (Esc)"><FileIcon name="close" /></button>
    </div>
    {location && <>
      <div id="search-scope">
        <bdi>{location.trail[0].name}</bdi> · On disk · {symbols ? 'JS/TS, Python and Rust' : 'Literal'} · {options.ignoreCase ? 'Case-insensitive' : 'Case-sensitive'}
      </div>
      <div className="picker-search search-query">
        <FileIcon name="search" />
        <input ref={input} autoFocus role="combobox" aria-label={symbols ? 'Symbol name' : 'Search text'}
          aria-describedby={options.exactName ? 'search-scope exact-name-label' : options.wholeWord ? 'search-scope whole-word-label' : 'search-scope'}
          aria-autocomplete="none" aria-controls="file-matches" aria-expanded={!!count}
          aria-activedescendant={count ? 'match-' + index : undefined}
          autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={symbols ? 'Find a declaration by name' : 'Find literal text'} readOnly={opening}
          value={query} onChange={event => edit(event.target.value)} onKeyDown={keydown}
          onPaste={event => {
            if (/[\r\n]/.test(event.clipboardData.getData('text/plain'))) {
              event.preventDefault()
              edit(query)
              setError('Search for one line at a time.')
            }
          }} />
        <button disabled={pending || opening} onClick={search}>Search</button>
      </div>
      <MatchOptions kind={symbols ? kind : undefined} changeKind={changeKind} options={options} toggle={toggle} disabled={opening} search={search}
        path={path} editPath={value => edit(query, value)} rejectPath={message => { edit(query); setError(message) }} />
    </>}
    {error && <p id="search-error" role="alert">{error}</p>}
    <SearchResults symbols={symbols} ignoreCase={options.ignoreCase} wholeWord={options.wholeWord} results={results}
      query={query} index={index} choose={choose} />
    {(status || count > 0) && <div className="picker-footer">
      <span role="status">{status}</span>
      {count > 0 ? <span>↑ ↓ Navigate · Enter Open</span> : <span>{symbols ? 'Up to 100 declarations' : 'First match per line'}</span>}
    </div>}
  </dialog>
}
