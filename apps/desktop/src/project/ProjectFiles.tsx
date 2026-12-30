import { modifier, optionModifier } from '../shortcuts'
import { invoke } from '@tauri-apps/api/core'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { BrowserIcon, EntryIcon } from '../folders/BrowserIcon'
import type { Entry } from '../folders/Directory'
import { useFileHint } from '../navigation/useFileHint'
import './projectFiles.css'

export type Project = {
  id: string
  name: string
  current: string
  visible: boolean
  toggle: () => void
  open: (id: string, path: string) => Promise<boolean>
}

type Listing = { entries: Entry[]; truncated: boolean }
type Props = { project: Project; visible: boolean; focusEditor: () => void; disabled: boolean }

function EntryName({ name }: { name: string }) {
  const tail = name.match(/[a-zA-Z0-9._-]{1,8}$/)?.[0]
  if (!tail || name.length <= 12) return <bdi>{name}</bdi>
  return <bdi className="project-name"><span>{name.slice(0, -tail.length)}</span>{tail}</bdi>
}

export function ProjectFiles({ project, visible: shown, focusEditor, disabled }: Props) {
  const { id, name, current, open } = project
  const home = current.split('/').slice(0, -1).join('/')
  const [path, setPath] = useState(home)
  const [revision, setRevision] = useState(0)
  const [listing, setListing] = useState<Listing>()
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [opening, setOpening] = useState(false)
  const restore = useRef<HTMLButtonElement | null>(null)
  const refresh = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const { events, hint } = useFileHint()
  const parent = path.split('/').slice(0, -1).join('/')
  const visible = listing?.entries.filter(entry => entry.name.toLowerCase().includes(query.toLowerCase())) ?? []

  useEffect(() => {
    let active = true
    invoke<Listing>('list_workspace', { id, relativePath: path }).then(
      result => { if (active) setListing(result) },
      reason => {
        if (!active) return
        if (input.current?.matches(':focus')) refresh.current?.focus()
        setError(String(reason))
      },
    )
    return () => { active = false }
  }, [id, path, revision])

  useEffect(() => {
    list.current?.querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest' })
  }, [listing])

  useLayoutEffect(() => {
    if (opening || !restore.current) return
    restore.current.focus({ preventScroll: true })
    restore.current = null
  }, [opening])

  useLayoutEffect(() => {
    if (revision) input.current?.focus()
  }, [revision])

  function browse(next: string) {
    setListing(undefined)
    setQuery('')
    setError('')
    setPath(next)
    setRevision(value => value + 1)
  }

  async function activate(entry: Entry, button: HTMLButtonElement) {
    if (entry.directory) return browse(entry.relativePath)
    if (entry.relativePath === current) return focusEditor()
    if (disabled || opening) return
    restore.current = button
    setOpening(true)
    setError('')
    try {
      await open(id, entry.relativePath)
    } catch (reason) {
      setError(String(reason))
    } finally {
      setOpening(false)
    }
  }

  function move(event: KeyboardEvent<HTMLElement>) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.altKey && (event.key !== 'ArrowUp' || !path)) return
    const rows = Array.from(list.current?.querySelectorAll('button') ?? [])
    const index = rows.indexOf(event.target as HTMLButtonElement)
    if (event.altKey) browse(parent)
    else if (event.key === 'Escape') {
      if (query) { setQuery(''); input.current?.focus() }
      else focusEditor()
    } else if (event.key === 'ArrowDown') rows[Math.min(index + 1, rows.length - 1)]?.focus()
    else if (event.key === 'ArrowUp') (rows[index - 1] ?? input.current)?.focus()
    else if (event.key === 'Enter' && event.target === input.current) rows[0]?.click()
    else if (index < 0) return
    else if (event.key === 'Home') rows[0]?.focus()
    else if (event.key === 'End') rows.at(-1)?.focus()
    else if ((event.key === 'ArrowLeft' || event.key === 'Backspace') && path) browse(parent)
    else if (event.key === 'ArrowRight' && visible[index]?.directory) rows[index].click()
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  return <nav id="project-files" hidden={!shown} aria-label="Project files" onKeyDown={move} inert={opening}>
    <header>
      {path ? <>
        <button className="action" aria-label="Parent folder" title={'Parent folder · ' + optionModifier + '↑'} aria-keyshortcuts="Alt+ArrowUp" onClick={() => browse(parent)}><BrowserIcon icon="back" /></button>
        <button className="action project-root" title={'Return to ' + name} onClick={() => browse('')}>
          <bdi>{path.split('/').at(-1)}</bdi>
        </button>
      </> : <h2 className="project-root">Project</h2>}
      <button ref={refresh} className="action" aria-label="Refresh files" title="Refresh files" onClick={() => browse(path)}><BrowserIcon icon="refresh" /></button>
    </header>
    {(listing || !error) && <label><BrowserIcon icon="search" /><input ref={input} type="search" placeholder={listing?.truncated ? 'Filter listed files' : 'Filter files'} aria-label="Filter project folder"
      autoComplete="off" spellCheck={false} value={query} onChange={event => setQuery(event.target.value)} /></label>}
    {error && <p role="alert">{error}</p>}
    {!listing && !error && <p role="status">Loading files…</p>}
    {listing?.truncated && !!visible.length && <p>Partial listing</p>}
    {listing && !visible.length && <p role="status">
      {listing.truncated ? <>No matches in this listing. Try Quick Open ({modifier}P).</> :
        query ? 'No matching files' : 'Empty folder'}
    </p>}
    {hint}
    <ul ref={list} onBlur={events.onBlur} onKeyDownCapture={events.onKeyDownCapture} onClickCapture={events.onClickCapture}
      onFocus={event => {
        const row = event.target
        if (!row.matches('button:focus-visible')) return
        const label = row.querySelector('bdi span, bdi:not(.project-name)')
        if (label && label.scrollWidth > label.clientWidth) events.onFocus(event)
      }}>{visible.map(entry => <li key={entry.relativePath}>
      <button className="action" aria-label={entry.name} data-hint={entry.name} aria-current={entry.relativePath === current ? 'page' : undefined}
        disabled={disabled && !entry.directory} title={entry.relativePath} onClick={event => activate(entry, event.currentTarget)}>
        {entry.directory ? <BrowserIcon icon="folder" /> : <EntryIcon name={entry.name} />}
        <EntryName name={entry.name} />
        {entry.directory && <BrowserIcon icon="next" />}
      </button>
    </li>)}</ul>
  </nav>
}
