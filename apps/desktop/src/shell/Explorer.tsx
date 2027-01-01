import { invoke } from '@tauri-apps/api/core'
import { Fragment, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { command } from '../shortcuts'
import { Button, Dialog, IconButton } from '../ui/controls'
import { FileMark, Icon } from '../ui/icons'
import type { ChangeKind } from '../tools/useGit'
import { Menu, type MenuItem } from './Menu'
import { NameField } from './NameField'

export type Folder = { id: string; name: string }
type Entry = { name: string; relativePath: string; directory: boolean }
type Listing = { entries: Entry[]; truncated: boolean }
type Row = Entry & { depth: number; open: boolean }

const order = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')))
const inside = (path: string, folder: string) => path === folder || path.startsWith(folder + '/')

/** What can be done to the folder. Each one answers with what went wrong, if anything did. */
export type FileActions = {
  create: (parent: string, name: string, directory: boolean) => Promise<string | undefined>
  rename: (path: string, name: string) => Promise<string | undefined>
  trash: (path: string) => Promise<string | undefined>
  /** Open files with unsaved edits in this file or folder. */
  unsaved: (path: string) => number
}

function parents(path: string) {
  const parts = path.split('/')
  return parts.slice(0, -1).map((_, index) => parts.slice(0, index + 1).join('/'))
}

export function Explorer({ folder, current, actions, changed, turn, onOpen, onBeside }: {
  folder: Folder; current?: string; actions: FileActions; onOpen: (path: string) => void
  onBeside: (path: string) => void
  /** What Git says about each file. */
  changed: ReadonlyMap<string, ChangeKind>
  /** Goes up when something else may have added or removed files. */
  turn: number
}) {
  const [listings, setListings] = useState(new Map<string, Listing | string>())
  const [open, setOpen] = useState(new Set(['']))
  const [active, setActive] = useState('')
  const [menu, setMenu] = useState<{ row?: Row; x: number; y: number }>()
  const [naming, setNaming] = useState<{ path: string } | { parent: string; directory: boolean }>()
  const [removing, setRemoving] = useState<Row>()
  const tree = useRef<HTMLUListElement>(null)
  const requested = useRef(new Set<string>())
  /** A row to put the keyboard on once the list shows it. */
  const wanted = useRef<string>(undefined)
  const { id } = folder

  function refresh() {
    requested.current = new Set()
    setListings(new Map())
  }

  /** Reads one folder again, and forgets what was inside something that is gone. */
  function reread(parent: string, gone?: string) {
    requested.current.delete(parent)
    if (gone) for (const path of requested.current) if (inside(path, gone)) requested.current.delete(path)
    setListings(previous => new Map([...previous].filter(([path]) => !gone || !inside(path, gone))))
  }

  const load = useEffectEvent(() => {
    const batch = requested.current
    for (const relativePath of open) {
      if (batch.has(relativePath)) continue
      batch.add(relativePath)
      invoke<Listing>('list_workspace', { id, relativePath }).catch(reason => String(reason)).then(listing => {
        if (batch === requested.current) setListings(previous => new Map(previous).set(relativePath, listing))
      })
    }
  })
  useEffect(() => load(), [open, listings])

  // The old list stays until the new one is here, so nothing jumps.
  const reload = useEffectEvent(() => {
    const batch = requested.current = new Set(open)
    for (const relativePath of open) {
      invoke<Listing>('list_workspace', { id, relativePath }).then(listing => {
        if (batch === requested.current) setListings(previous => new Map(previous).set(relativePath, listing))
      }, () => {})
    }
  })
  const first = useRef(turn)
  useEffect(() => { if (turn !== first.current) reload() }, [turn])

  useEffect(() => {
    if (!current) return
    setOpen(previous => new Set([...previous, ...parents(current)]))
    setActive(current)
  }, [current])

  const rows = useMemo(() => {
    const result: Row[] = []
    function visit(path: string, depth: number) {
      const listing = listings.get(path)
      if (!listing || typeof listing === 'string') return
      const sorted = [...listing.entries].sort((a, b) =>
        Number(b.directory) - Number(a.directory) || order.compare(a.name, b.name))
      for (const entry of sorted) {
        const expanded = entry.directory && open.has(entry.relativePath)
        result.push({ ...entry, depth, open: expanded })
        if (expanded) visit(entry.relativePath, depth + 1)
      }
    }
    visit('', 0)
    return result
  }, [listings, open])

  const root = listings.get('')
  const truncated = [...listings].some(([path, listing]) => open.has(path) && typeof listing !== 'string' && listing.truncated)
  const focusable = rows.some(row => row.relativePath === active) ? active : rows[0]?.relativePath

  useEffect(() => {
    tree.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [current, rows.length])

  useEffect(() => {
    if (!wanted.current || !rows.some(row => row.relativePath === wanted.current)) return
    focusRow(wanted.current)
    wanted.current = undefined
  }, [rows])

  function toggle(path: string, expand = !open.has(path)) {
    setOpen(previous => {
      const next = new Set(previous)
      if (expand) next.add(path)
      else next.delete(path)
      return next
    })
  }

  /** Starts in the folder that was asked for, or where the reader is now. */
  function startNew(directory: boolean, row: Row | null | undefined = rows.find(item => item.relativePath === active)) {
    const parent = !row ? '' : row.directory ? row.relativePath : parentOf(row.relativePath)
    if (parent) toggle(parent, true)
    setNaming({ parent, directory })
  }

  async function create(parent: string, name: string, directory: boolean) {
    const problem = await actions.create(parent, name, directory)
    if (problem) return problem
    setNaming(undefined)
    const path = (parent && parent + '/') + name
    setActive(path)
    if (directory) wanted.current = path
    reread(parent)
  }

  async function rename(row: Row, name: string) {
    const from = row.relativePath
    const problem = await actions.rename(from, name)
    if (problem) return problem
    const parent = parentOf(from)
    const to = (parent && parent + '/') + name
    setNaming(undefined)
    setActive(to)
    wanted.current = to
    setOpen(previous => new Set([...previous].map(path => inside(path, from) ? to + path.slice(from.length) : path)))
    reread(parent, from)
  }

  async function remove(row: Row) {
    setRemoving(undefined)
    const path = row.relativePath
    const at = rows.indexOf(row)
    const next = rows.slice(at).find(other => !inside(other.relativePath, path)) ?? rows[at - 1]
    if (await actions.trash(path)) return
    setActive(next?.relativePath ?? '')
    wanted.current = next?.relativePath
    setOpen(previous => new Set([...previous].filter(other => !inside(other, path))))
    reread(parentOf(path), path)
  }

  const focusRow = (path: string) => tree.current?.querySelector<HTMLElement>('[data-path="' + CSS.escape(path) + '"]')?.focus()

  function options(row?: Row): MenuItem[] {
    const add: MenuItem[] = [
      { label: 'New file', run: () => startNew(false, row ?? null) }, { label: 'New folder', run: () => startNew(true, row ?? null) },
    ]
    const open: MenuItem[] = row && !row.directory ? [{ label: 'Open to the side', run: () => onBeside(row.relativePath) }, 'line'] : []
    return !row ? add : [...open, ...add, 'line',
      { label: 'Rename', hint: 'F2', run: () => setNaming({ path: row.relativePath }) },
      { label: 'Move to Trash', hint: command + '⌫', run: () => setRemoving(row) }]
  }

  function choose(row: Row) {
    setActive(row.relativePath)
    if (row.directory) toggle(row.relativePath)
    else onOpen(row.relativePath)
  }

  function move(index: number) {
    const row = rows[Math.min(rows.length - 1, Math.max(0, index))]
    if (!row) return
    setActive(row.relativePath)
    focusRow(row.relativePath)
  }

  function keydown(event: KeyboardEvent, row: Row, index: number) {
    const { key } = event
    if (key === 'Backspace' && (event.metaKey || event.ctrlKey) && !event.altKey) {
      event.preventDefault()
      return setRemoving(row)
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return
    if (key === 'ArrowDown') move(index + 1)
    else if (key === 'ArrowUp') move(index - 1)
    else if (key === 'Home') move(0)
    else if (key === 'End') move(rows.length - 1)
    else if (key === 'F2') setNaming({ path: row.relativePath })
    else if (key === 'ContextMenu' || key === 'F10' && event.shiftKey) {
      const { left, bottom } = event.currentTarget.getBoundingClientRect()
      setMenu({ row, x: left + 20, y: bottom })
    }
    else if (key === 'ArrowRight' && row.directory) row.open ? move(index + 1) : toggle(row.relativePath, true)
    else if (key === 'ArrowLeft' && row.open) toggle(row.relativePath, false)
    else if (key === 'ArrowLeft') {
      const parent = row.relativePath.slice(0, Math.max(0, row.relativePath.lastIndexOf('/')))
      const at = rows.findIndex(other => other.relativePath === parent)
      if (at >= 0) move(at)
    } else if (key === 'Enter' || key === ' ') choose(row)
    else return
    event.preventDefault()
  }

  const closeMenu = useCallback(() => setMenu(undefined), [])
  const adding = naming && 'parent' in naming ? naming : undefined
  function stopNaming(row?: Row) {
    setNaming(undefined)
    if (row) setTimeout(() => { if (document.activeElement === document.body) focusRow(row.relativePath) })
  }
  const newRow = (depth: number) => adding && <li key="new" role="none" className="naming" style={{ paddingLeft: 10 + depth * 14 }}>
    {adding.directory ? <span className="twist"><Icon name="right" size={13} /></span> : <FileMark name="" />}
    <NameField label={adding.directory ? 'Name of the new folder' : 'Name of the new file'} initial=""
      onName={name => create(adding.parent, name, adding.directory)} onCancel={() => stopNaming()} />
  </li>

  return <nav className="explorer" aria-label="Explorer">
    <header className="explorer-head">
      <h2 title={folder.name}>{folder.name}</h2>
      <IconButton icon="new-file" label="New file" onClick={() => startNew(false)} />
      <IconButton icon="new-folder" label="New folder" onClick={() => startNew(true)} />
      <IconButton icon="refresh" label="Refresh folder" onClick={refresh} />
    </header>
    <ul role="tree" aria-label={'Files in ' + folder.name} ref={tree}
      onContextMenu={event => { event.preventDefault(); setMenu({ x: event.clientX, y: event.clientY }) }}>
      {adding?.parent === '' && newRow(0)}
      {rows.map((row, index) => <Fragment key={row.relativePath}>
        <li role="treeitem" aria-level={row.depth + 1}
          aria-expanded={row.directory ? row.open : undefined} aria-current={row.relativePath === current || undefined}
          data-path={row.relativePath} data-change={changed.get(row.relativePath)} data-menu={menu?.row?.relativePath === row.relativePath || undefined}
          tabIndex={row.relativePath === focusable ? 0 : -1}
          style={{ paddingLeft: 10 + row.depth * 14 }} title={row.relativePath}
          onClick={() => choose(row)} onKeyDown={event => keydown(event, row, index)}
          onContextMenu={event => { event.preventDefault(); event.stopPropagation(); setMenu({ row, x: event.clientX, y: event.clientY }) }}>
          {row.directory
            ? <span className="twist" data-open={row.open || undefined}><Icon name="right" size={13} /></span>
            : <FileMark name={row.name} />}
          {naming && 'path' in naming && naming.path === row.relativePath
            ? <NameField label={'New name for ' + row.name} initial={row.name} onName={name => rename(row, name)} onCancel={() => stopNaming(row)} />
            : <>
              <span className="entry">{row.name}</span>
              <button type="button" className="more" tabIndex={-1} aria-label={'More for ' + row.name} onClick={event => {
                event.stopPropagation()
                const { left, bottom } = event.currentTarget.getBoundingClientRect()
                setMenu({ row, x: left, y: bottom + 4 })
              }}><Icon name="more" size={14} /></button>
            </>}
        </li>
        {adding?.parent === row.relativePath && newRow(row.depth + 1)}
      </Fragment>)}
    </ul>
    {menu && <Menu label={menu.row ? 'Actions for ' + menu.row.name : 'Folder actions'} at={menu} items={options(menu.row)} onClose={closeMenu} />}
    {removing && <Dialog label="Move to Trash" className="confirm" onClose={() => setRemoving(undefined)}>
      <h2>Move {removing.name} to the Trash?</h2>
      <p>{removing.directory && 'Everything in the folder goes with it, including files Glimpse doesn’t list. '}
        {actions.unsaved(removing.relativePath) > 0 && 'Edits you haven’t saved will be lost. '}
        You can put the {removing.directory ? 'folder' : 'file'} back from the Trash.</p>
      <div><Button autoFocus onClick={() => setRemoving(undefined)}>Cancel</Button>
        <Button primary onClick={() => void remove(removing)}>Move to Trash</Button></div>
    </Dialog>}
    {typeof root === 'string' && <p className="explorer-note" role="alert">{root}</p>}
    {typeof root === 'object' && !rows.length && !adding && <p className="explorer-note">There are no files to show in this folder.</p>}
    {truncated && <p className="explorer-note">This is a large folder, so some files aren’t listed. Use search to find them.</p>}
  </nav>
}
