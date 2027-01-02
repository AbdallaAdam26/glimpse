import { invoke } from '@tauri-apps/api/core'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { queryError, type Results } from '../search/search'
import { Dialog, Segmented } from '../ui/controls'
import { FileMark, Icon } from '../ui/icons'
import type { Target } from '../useDocument'
import { rankFiles } from './rank'

export type SearchMode = 'files' | 'text' | 'symbols' | 'commands'
export type Action = { label: string; hint?: string; run: () => void }
export type Symbol = { name: string; kind: string; line: number }
type Files = { files: string[]; truncated: boolean }
type Row = { path: string; action?: Action; symbol?: Symbol; target?: Target; preview?: { before: string; match: string; after: string } }

const modes = [{ value: 'files', label: 'Files' }, { value: 'text', label: 'Text' }, { value: 'symbols', label: 'In file' }, { value: 'commands', label: 'Commands' }] as const
const rowLimit = 100
const fields = {
  files: ['Find a file', 'Find a file by name'], text: ['Find text in all files', 'Find text in all files'],
  symbols: ['Find a name in this file', 'Go to a function or type in this file'], commands: ['Find a command', 'What do you want to do?'],
} as const
const marks = { files: 'search', text: 'text', symbols: 'part', commands: 'commands' } as const

/** Keeps the ones that have every word, with those that start with what was typed first. */
function matching<T>(items: readonly T[], query: string, name: (item: T) => string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const start = (item: T) => Number(!name(item).toLowerCase().startsWith(words[0] ?? ''))
  return items.filter(item => words.every(word => name(item).toLowerCase().includes(word))).sort((a, b) => start(a) - start(b))
}

function highlighted(preview: string, query: string) {
  const at = preview.toLowerCase().indexOf(query.toLowerCase())
  if (at < 0) return { before: preview.trimStart(), match: '', after: '' }
  const from = Math.max(0, at - 30)
  return {
    before: (from ? '…' : '') + preview.slice(from, at).trimStart(),
    match: preview.slice(at, at + query.length), after: preview.slice(at + query.length),
  }
}

export function SearchDialog({ folder, mode, actions, symbols, onMode, onOpen, onJump, onClose }: {
  folder: string | undefined
  mode: SearchMode
  actions: readonly Action[]
  /** Names in the open file, when there is one. */
  symbols?: () => Promise<Symbol[]>
  onMode: (mode: SearchMode) => void
  onJump: (line: number) => void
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
  const [names, setNames] = useState<Symbol[]>()

  useEffect(() => {
    if (!folder) return
    let live = true
    invoke<Files>('workspace_files', { id: folder }).then(
      result => { if (live) setFiles(result) },
      reason => { if (live) setError(String(reason)) },
    )
    return () => { live = false }
  }, [folder])

  useEffect(() => {
    if (mode !== 'symbols' || names || !symbols) return
    let live = true
    symbols().catch(() => []).then(found => { if (live) setNames(found) })
    return () => { live = false }
  }, [mode])

  useEffect(() => {
    setActive(0)
    if (mode !== 'files') setError('')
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
    if (mode === 'commands') return matching(actions, query, action => action.label).map(action => ({ path: '', action }))
    if (mode === 'symbols') return matching(names ?? [], query, symbol => symbol.name).slice(0, rowLimit).map(symbol => ({ path: '', symbol }))
    if (mode === 'files') return rankFiles(files?.files ?? [], query).map(path => ({ path }))
    return (hits?.results.matches ?? []).slice(0, rowLimit).map(({ relativePath, line, column, preview }) => ({
      path: relativePath, target: { line, column }, preview: highlighted(preview, hits!.query),
    }))
  }, [mode, files, hits, query, names, actions])
  const selected = Math.min(active, rows.length - 1)

  useEffect(() => {
    list.current?.children[selected]?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  function choose(row: Row | undefined) {
    if (!row) return
    onClose()
    // The box gives the keyboard back as it closes, and an action may want it after that.
    if (row.action) setTimeout(row.action.run)
    else if (row.symbol) onJump(row.symbol.line)
    else onOpen(row.path, row.target)
  }

  function keydown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown') setActive(Math.min(rows.length - 1, selected + 1))
    else if (event.key === 'ArrowUp') setActive(Math.max(0, selected - 1))
    else if (event.key === 'Enter') choose(rows[selected])
    else return
    event.preventDefault()
  }

  const waiting = mode === 'commands' ? false : mode === 'symbols' ? !!symbols && !names : mode === 'files' ? !files && !error : !!query && !error && hits?.query !== query
  const truncated = mode === 'files' ? files?.truncated : mode === 'text' && hits?.results.truncated
  return <Dialog label="Search the folder" className="search" onClose={onClose}>
    <div className="search-field">
      <Icon name={marks[mode]} />
      <input ref={input} autoFocus type="text" value={query} spellCheck={false} autoComplete="off"
        role="combobox" aria-expanded={rows.length > 0} aria-controls={listId}
        aria-activedescendant={rows.length ? listId + selected : undefined}
        aria-label={fields[mode][0]}
        placeholder={fields[mode][1]}
        onChange={event => setQuery(event.target.value)} onKeyDown={keydown} />
      <Segmented label="Search in" value={mode} options={folder ? modes : modes.slice(2)} onChange={next => { onMode(next); input.current?.focus() }} />
    </div>
    <ul className="search-list" role="listbox" id={listId} aria-label="Results" ref={list}>
      {rows.map((row, index) => {
        const slash = row.path.lastIndexOf('/')
        const { action, symbol } = row
        return <li key={action?.label ?? (symbol ? symbol.name + symbol.line : row.path + (row.target?.line ?? ''))} id={listId + index} role="option" aria-selected={index === selected}
          onPointerMove={() => { if (index !== selected) setActive(index) }} onClick={() => choose(row)}>
          {action ? <><span className="result-name wide">{action.label}</span>{action.hint && <kbd>{action.hint}</kbd>}</>
            : symbol ? <><span className="result-name">{symbol.name}</span><span className="result-folder">{symbol.kind}</span><kbd>{symbol.line}</kbd></> : <>
          <FileMark name={row.path} />
          <span className="result-name">{row.path.slice(slash + 1)}{row.target && <small>:{row.target.line}</small>}</span>
          {row.preview
            ? <code className="result-line">{row.preview.before}<mark>{row.preview.match}</mark>{row.preview.after}</code>
            : <span className="result-folder">{row.path.slice(0, Math.max(0, slash))}</span>}</>}
        </li>
      })}
    </ul>
    {(error || waiting || truncated || !rows.length) && <p className="search-note" role="status">
      {error || (waiting ? 'Searching…' : !rows.length ? query || mode !== 'text' ? mode === 'symbols' && !query ? symbols ? 'This file has no names to jump to.' : 'Open a file first.' : 'Nothing found.' : 'Type to search inside every file in this folder.'
        : 'Showing the first results. Type more to narrow them down.')}
    </p>}
  </Dialog>
}
