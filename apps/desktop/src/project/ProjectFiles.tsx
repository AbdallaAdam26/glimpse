import { invoke } from '@tauri-apps/api/core'
import { ChevronDown, ChevronsDownUp, Crosshair, EllipsisVertical, Minus, Search } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useFileHint } from '../navigation/useFileHint'
import { ProjectMenu, type Menu } from './ProjectMenu'
import { ProjectRow } from './ProjectRow'
import { useProjectTree, type Row } from './useProjectTree'
import { useProjectWidth } from './useProjectWidth'
import './projectFiles.css'

export type Project = {
  id: string
  name: string
  current: string
  visible: boolean
  toggle: () => void
  open: (id: string, path: string) => Promise<boolean>
}

type Props = {
  project: Project; path: string; original: string; dirty: boolean
  focusEditor: () => void; disabled: boolean
}

export function ProjectFiles({ project, path, original, dirty, focusEditor, disabled }: Props) {
  const { current, toggle } = project
  const [filter, setFilter] = useState<string>()
  const [opening, setOpening] = useState(false)
  const [message, setMessage] = useState('')
  const [marker, setMarker] = useState('')
  const [menu, setMenu] = useState<Menu>()
  const close = useCallback(() => setMenu(undefined), [])
  const tree = useProjectTree(project, path.slice(0, -current.length), filter ?? '')
  const { rows, memory, indexed, loading } = tree
  const { width, handle, overlay } = useProjectWidth()
  const list = useRef<HTMLUListElement>(null)
  const restore = useRef<HTMLButtonElement | null>(null)
  const locate = useRef<string | null>(null)
  const restored = useRef(false)
  const { events, hint } = useFileHint()
  const buttons = () => Array.from(list.current?.querySelectorAll('button') ?? [])

  useLayoutEffect(() => {
    if (overlay) list.current?.focus()
  }, [overlay])

  useLayoutEffect(() => {
    if (opening || !restore.current) return
    restore.current.focus({ preventScroll: true })
    restore.current = null
  }, [opening])

  useLayoutEffect(() => {
    if (indexed) restored.current = false
    if (!list.current || loading) return
    if (locate.current !== null) {
      const target = buttons().find(button => button.dataset.path === locate.current)
      if (target) target.focus()
      else setMessage('File outside this listing. Try Quick Open.')
      locate.current = null
    } else if (!indexed && !restored.current) {
      list.current.scrollTop = memory.scroll
      if (memory.current !== current) list.current.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
    }
    restored.current = !indexed
  }, [rows, indexed, loading, memory, current])

  useEffect(() => {
    if (!overlay || opening) return
    function outside(event: PointerEvent) {
      if (event.target instanceof Element && !event.target.closest('#project-files,[aria-controls=project-files],dialog')) toggle()
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [overlay, opening, toggle])

  useEffect(() => {
    setMarker('')
    setMessage('')
  }, [original])

  function hide() {
    toggle()
    focusEditor()
  }
  function reveal(target: string) {
    setFilter(undefined)
    setMessage('')
    locate.current = target
    tree.reveal(target)
  }
  function refresh() {
    setMarker('')
    setMessage('')
    list.current?.focus()
    tree.refresh()
  }
  async function compare() {
    setMarker('')
    try {
      const snapshot = await invoke<{ text: string | null }>('compare_active_git', { expectedPath: path })
      const status = snapshot.text === null ? '?' : snapshot.text !== original ? 'M' : ''
      setMarker(status)
      setMessage(status ? '' : 'Saved file matches HEAD')
    } catch (reason) {
      setMessage(String(reason))
    }
  }
  async function activate(row: Row, button: HTMLButtonElement) {
    if (row.directory) return tree.toggle(row.relativePath)
    if (row.relativePath === current) return overlay ? hide() : focusEditor()
    if (disabled || opening) return
    restore.current = button
    setOpening(true)
    setMessage('')
    try {
      if (await project.open(project.id, row.relativePath) && overlay) toggle()
    } catch (reason) {
      setMessage(String(reason))
    } finally {
      setOpening(false)
    }
  }
  function context(row: Row, anchor: HTMLButtonElement, x?: number, y?: number) {
    const items: Menu['items'] = [[row.directory ? row.expanded ? 'Collapse' : 'Expand' : 'Open', () => activate(row, anchor)]]
    if (indexed) items.push(['Reveal in project', () => reveal(row.relativePath)])
    if (row.relativePath === current) items.push(['Check saved file against HEAD', compare])
    if (row.relativePath) items.push(['Copy relative path', async () => {
      try { await navigator.clipboard.writeText(row.relativePath) }
      catch { setMessage('Could not copy path') }
    }])
    setMenu({ anchor, items, x, y })
  }

  function move(event: KeyboardEvent<HTMLElement>) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.defaultPrevented) return
    const targets = buttons()
    const i = targets.indexOf(event.target as HTMLButtonElement)
    const row = rows[i]
    const input = event.target instanceof HTMLInputElement
    const parent = () => targets[rows.findIndex(r => r.relativePath === row.relativePath.split('/').slice(0, -1).join('/'))]?.focus()
    if (event.key === 'Escape') {
      if (filter !== undefined) {
        setFilter(undefined)
        list.current?.focus({ preventScroll: true })
      } else if (overlay) hide()
      else focusEditor()
    } else if (event.altKey && event.key === 'ArrowUp' && row && !indexed) {
      parent()
    } else if (event.altKey) return
    else if (!input && event.key.length === 1 && event.key !== ' ') {
      setFilter(event.key)
      list.current?.parentElement?.querySelector('input')?.focus()
    } else if (event.key === 'ArrowDown') targets[Math.min(i + 1, targets.length - 1)]?.focus()
    else if (event.key === 'ArrowUp') targets[Math.max(i - 1, 0)]?.focus()
    else if (input && event.key === 'Enter') targets[0]?.click()
    else if (input) return
    else if (event.key === 'Home') targets[0]?.focus()
    else if (event.key === 'End') targets.at(-1)?.focus()
    else if (!row) return
    else if (event.key === 'ArrowLeft' || event.key === 'Backspace') {
      if (row.expanded) targets[i].click()
      else if (row.level > 1) parent()
    } else if (event.key === 'ArrowRight' && row.directory) {
      if (!row.expanded) targets[i].click()
      else if (rows[i + 1]?.level > row.level) targets[i + 1].focus()
    } else return
    event.preventDefault()
    event.stopPropagation()
  }

  return <nav id="project-files" style={{ width }} aria-label="Project files" onKeyDown={move} inert={opening}>
    <header>
      <button aria-haspopup="menu" onClick={event => setMenu({ anchor: event.currentTarget, items: [
        ['Project', () => tree.setFlat(false), !tree.flat], ['Files', () => tree.setFlat(true), tree.flat],
      ] })}>{tree.flat ? 'Files' : 'Project'}<ChevronDown /></button>
      <button title="Locate current file" onClick={() => reveal(current)}><Crosshair /></button>
      <button title="Collapse all" disabled={indexed} onClick={tree.collapse}><ChevronsDownUp /></button>
      <button title="Project options" aria-haspopup="menu" onClick={event => setMenu({ anchor: event.currentTarget, items: [
        ['Filter files', () => setFilter('')], ['Refresh files', refresh],
        ['Sort descending', () => tree.setDescending(!tree.descending), tree.descending],
        ['Folders first', () => tree.setFoldersFirst(!tree.foldersFirst), tree.foldersFirst],
        ['Check saved file against HEAD', compare],
      ] })}><EllipsisVertical /></button>
      <button title="Hide project" onClick={hide}><Minus /></button>
    </header>
    {filter !== undefined && <label><Search /><input autoFocus type="search" placeholder="Filter files" aria-label="Filter files"
      autoComplete="off" spellCheck={false} value={filter} onChange={event => setFilter(event.target.value)} /></label>}
    {tree.error && <p role="alert">{tree.error} <button onClick={refresh}>Refresh files</button></p>}
    {message && <p role="status" onClick={() => setMessage('')}>{message}</p>}
    {tree.truncated && <p>Partial listing · Try Quick Open</p>}
    {loading && <p role="status">Loading files…</p>}
    {!loading && !tree.error && !rows.length && <p role="status">{tree.truncated ? 'No matches in this listing' : 'No matching files'}</p>}
    {!indexed && !loading && !tree.error && !tree.truncated && rows.length === 1 && rows[0].expanded && <p role="status">Empty folder</p>}
    {hint}
    <ul ref={list} role="tree" aria-label="Project" tabIndex={0} {...events}
      onScroll={event => { if (!indexed && restored.current) memory.scroll = event.currentTarget.scrollTop }}>
      {rows.map(row => <ProjectRow key={row.relativePath} row={row} current={row.relativePath === current}
        indexed={indexed} dirty={dirty} marker={marker} activate={activate} context={context} />)}
    </ul>
    {menu && <ProjectMenu menu={menu} close={close} />}
    {handle}
  </nav>
}
