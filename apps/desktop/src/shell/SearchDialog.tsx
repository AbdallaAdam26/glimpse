import { invoke } from '@tauri-apps/api/core'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { queryError, type Results } from '../search/search'
import { Dialog, Segmented } from '../ui/controls'
import { FileMark, Icon } from '../ui/icons'
import type { Target } from '../useDocument'
import { rankFiles } from './rank'

export type SearchMode = 'files' | 'text'
type Files = { files: string[]; truncated: boolean }
type Row = { path: string; target?: Target; preview?: { before: string; match: string; after: string } }

const modes = [{ value: 'files', label: 'Files' }, { value: 'text', label: 'Text' }] as const
const rowLimit = 100

function highlighted(preview: string, query: string) {
  const at = preview.toLowerCase().indexOf(query.toLowerCase())
  if (at < 0) return { before: preview.trimStart(), match: '', after: '' }
  const from = Math.max(0, at - 30)
  return {
    before: (from ? '…' : '') + preview.slice(from, at).trimStart(),
    match: preview.slice(at, at + query.length), after: preview.slice(at + query.length),
  }
}

export function SearchDialog({ folder, mode, onMode, onOpen, onClose }: {
  folder: string
  mode: SearchMode
  onMode: (mode: SearchMode) => void
  onOpen: (path: string, target?: Target) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const [files, setFiles] = useState<Files>()
  const [hits, setHits] = useState<{ query: string; results: Results }>()
  const [error, setError] = useState('')
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const listId = useId()

  useEffect(() => {
    let live = true
    invoke<Files>('workspace_files', { id: folder }).then(
      result => { if (live) setFiles(result) },
      reason => { if (live) setError(String(reason)) },
    )
    return () => { live = false }
  }, [folder])

  useEffect(() => {
    setActive(0)
    if (mode !== 'text') return
    const problem = query && queryError(query)
    setError(problem)
    if (!query || problem) return setHits(undefined)
    let live = true
    const timer = setTimeout(() => {
      const args = { id: folder, query, ignoreCase: true }
      invoke<Results>('search_workspace', args).then(
        results => { if (live) setHits({ query, results }) },
        reason => { if (live) setError(String(reason)) },
      )
    }, 220)
    return () => { live = false; clearTimeout(timer) }
  }, [folder, mode, query])

  const rows = useMemo((): Row[] => {
    if (mode === 'files') return rankFiles(files?.files ?? [], query).map(path => ({ path }))
    return (hits?.results.matches ?? []).slice(0, rowLimit).map(({ relativePath, line, column, preview }) => ({
      path: relativePath, target: { line, column }, preview: highlighted(preview, hits!.query),
    }))
  }, [mode, files, hits, query])
  const selected = Math.min(active, rows.length - 1)

  useEffect(() => {
    list.current?.children[selected]?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  function choose(row: Row | undefined) {
    if (!row) return
    onClose()
    onOpen(row.path, row.target)
  }

  function keydown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown') setActive(Math.min(rows.length - 1, selected + 1))
    else if (event.key === 'ArrowUp') setActive(Math.max(0, selected - 1))
    else if (event.key === 'Enter') choose(rows[selected])
    else return
    event.preventDefault()
  }

  const waiting = mode === 'files' ? !files && !error : !!query && !error && hits?.query !== query
  const truncated = mode === 'files' ? files?.truncated : hits?.results.truncated
  return <Dialog label="Search the folder" className="search" onClose={onClose}>
    <div className="search-field">
      <Icon name={mode === 'files' ? 'search' : 'text'} />
      <input ref={input} autoFocus type="text" value={query} spellCheck={false} autoComplete="off"
        role="combobox" aria-expanded={rows.length > 0} aria-controls={listId}
        aria-activedescendant={rows.length ? listId + selected : undefined}
        aria-label={mode === 'files' ? 'Find a file' : 'Find text in all files'}
        placeholder={mode === 'files' ? 'Find a file by name' : 'Find text in all files'}
        onChange={event => setQuery(event.target.value)} onKeyDown={keydown} />
      <Segmented label="Search in" value={mode} options={modes} onChange={next => { onMode(next); input.current?.focus() }} />
    </div>
    <ul className="search-list" role="listbox" id={listId} aria-label="Results" ref={list}>
      {rows.map((row, index) => {
        const slash = row.path.lastIndexOf('/')
        return <li key={row.path + (row.target?.line ?? '')} id={listId + index} role="option" aria-selected={index === selected}
          onPointerMove={() => { if (index !== selected) setActive(index) }} onClick={() => choose(row)}>
          <FileMark name={row.path} />
          <span className="result-name">{row.path.slice(slash + 1)}{row.target && <small>:{row.target.line}</small>}</span>
          {row.preview
            ? <code className="result-line">{row.preview.before}<mark>{row.preview.match}</mark>{row.preview.after}</code>
            : <span className="result-folder">{row.path.slice(0, Math.max(0, slash))}</span>}
        </li>
      })}
    </ul>
    {(error || waiting || truncated || !rows.length) && <p className="search-note" role="status">
      {error || (waiting ? 'Searching…' : !rows.length ? query || mode === 'files' ? 'Nothing found.' : 'Type to search inside every file in this folder.'
        : 'Showing the first results. Type more to narrow them down.')}
    </p>}
  </Dialog>
}
