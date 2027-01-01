import { invoke } from '@tauri-apps/api/core'
import { useEffect, useEffectEvent, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { IconButton } from '../ui/controls'
import { FileMark, Icon } from '../ui/icons'

export type Folder = { id: string; name: string }
type Entry = { name: string; relativePath: string; directory: boolean }
type Listing = { entries: Entry[]; truncated: boolean }
type Row = Entry & { depth: number; open: boolean }

const order = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

function parents(path: string) {
  const parts = path.split('/')
  return parts.slice(0, -1).map((_, index) => parts.slice(0, index + 1).join('/'))
}

export function Explorer({ folder, current, onOpen }: { folder: Folder; current?: string; onOpen: (path: string) => void }) {
  const [listings, setListings] = useState(new Map<string, Listing | string>())
  const [open, setOpen] = useState(new Set(['']))
  const [active, setActive] = useState('')
  const tree = useRef<HTMLUListElement>(null)
  const requested = useRef(new Set<string>())
  const { id } = folder

  function refresh() {
    requested.current = new Set()
    setListings(new Map())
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

  function toggle(path: string, expand = !open.has(path)) {
    setOpen(previous => {
      const next = new Set(previous)
      if (expand) next.add(path)
      else next.delete(path)
      return next
    })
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
    tree.current?.querySelector<HTMLElement>('[data-path="' + CSS.escape(row.relativePath) + '"]')?.focus()
  }

  function keydown(event: KeyboardEvent, row: Row, index: number) {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const { key } = event
    if (key === 'ArrowDown') move(index + 1)
    else if (key === 'ArrowUp') move(index - 1)
    else if (key === 'Home') move(0)
    else if (key === 'End') move(rows.length - 1)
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

  return <nav className="explorer" aria-label="Explorer">
    <header className="explorer-head">
      <h2 title={folder.name}>{folder.name}</h2>
      <IconButton icon="refresh" label="Refresh folder" onClick={refresh} />
    </header>
    <ul role="tree" aria-label={'Files in ' + folder.name} ref={tree}>
      {rows.map((row, index) => <li key={row.relativePath} role="treeitem" aria-level={row.depth + 1}
        aria-expanded={row.directory ? row.open : undefined} aria-current={row.relativePath === current || undefined}
        data-path={row.relativePath} tabIndex={row.relativePath === focusable ? 0 : -1}
        style={{ paddingLeft: 10 + row.depth * 14 }} title={row.relativePath}
        onClick={() => choose(row)} onKeyDown={event => keydown(event, row, index)}>
        {row.directory
          ? <span className="twist" data-open={row.open || undefined}><Icon name="right" size={13} /></span>
          : <FileMark name={row.name} />}
        <span className="entry">{row.name}</span>
      </li>)}
    </ul>
    {typeof root === 'string' && <p className="explorer-note" role="alert">{root}</p>}
    {typeof root === 'object' && !rows.length && <p className="explorer-note">There are no files to show in this folder.</p>}
    {truncated && <p className="explorer-note">This is a large folder, so some files aren’t listed. Use search to find them.</p>}
  </nav>
}
