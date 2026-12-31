import { invoke } from '@tauri-apps/api/core'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Entry } from '../folders/Directory'
import { workspaceScan } from '../folders/workspaceScan'
import type { Project } from './ProjectFiles'

type Listing = { entries: Entry[]; truncated: boolean }
type Index = { files: string[]; truncated: boolean }
export type Row = Entry & { level: number; expanded?: boolean }
const projects = new Map<string, { expanded: Set<string>; scroll: number; current: string }>()
const order = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

function ancestors(path: string) {
  const parts = path.split('/')
  return parts.map((_, index) => parts.slice(0, index).join('/'))
}

export function useProjectTree({ id, current, name }: Project, root: string, query: string) {
  const [memory] = useState(() => projects.get(root) ?? { expanded: new Set<string>(), scroll: 0, current: '' })
  const [expanded, expand] = useState(() => memory.current === current ? memory.expanded :
    new Set([...memory.expanded, ...ancestors(current)]))
  const [flat, setFlat] = useState(() => localStorage.getItem('project.flat') === 'true')
  const [descending, setDescending] = useState(() => localStorage.getItem('project.desc') === 'true')
  const [foldersFirst, setFoldersFirst] = useState(() => localStorage.getItem('project.folders') !== 'false')
  const [folders, setFolders] = useState(new Map<string, Listing | Error>())
  const [index, setIndex] = useState<Index | Error>()
  const [revision, setRevision] = useState(0)
  const pending = useRef(new Set<string>())
  const indexed = flat || !!query

  useEffect(() => {
    Object.assign(memory, { expanded, current })
    projects.set(root, memory)
  }, [memory, expanded, current, root])
  useEffect(() => {
    localStorage.setItem('project.flat', String(flat))
    localStorage.setItem('project.desc', String(descending))
    localStorage.setItem('project.folders', String(foldersFirst))
  }, [flat, descending, foldersFirst])

  useEffect(() => {
    if (!indexed || index) return
    let live = true
    const timer = window.setTimeout(() => {
      workspaceScan<Index>('workspace_files', { id }, () => live).then(
        result => { if (live) setIndex(result) },
        reason => { if (live) setIndex(new Error(String(reason))) },
      )
    }, flat ? 0 : 120)
    return () => { live = false; clearTimeout(timer) }
  }, [indexed, index, id, flat, revision])

  const result = useMemo(() => {
    const rows: Row[] = []
    const requests: string[] = []
    const errors: string[] = []
    let truncated = false
    function visit(entry: Entry, level: number) {
      const path = entry.relativePath
      const open = entry.directory ? expanded.has(path) : undefined
      rows.push({ ...entry, level, expanded: open })
      if (!open) return
      const folder = folders.get(path)
      if (!folder) return requests.push(path)
      if (folder instanceof Error) return errors.push(entry.name + ' — ' + folder.message)
      truncated ||= folder.truncated
      const sorted = [...folder.entries].sort((a, b) =>
        (foldersFirst && a.directory !== b.directory ? a.directory ? -1 : 1 : 0) ||
        order.compare(a.name, b.name) * (descending ? -1 : 1))
      for (const child of sorted) visit(child, level + 1)
    }
    if (!indexed) visit({ name, relativePath: '', directory: true }, 1)
    else if (index instanceof Error) errors.push(index.message)
    else if (index) {
      truncated = index.truncated
      const term = query.toLowerCase()
      for (const path of index.files) {
        if (path.toLowerCase().includes(term)) rows.push({ name: path.split('/').at(-1)!, relativePath: path, directory: false, level: 1 })
      }
      rows.sort((a, b) => (order.compare(a.name, b.name) || order.compare(a.relativePath, b.relativePath)) * (descending ? -1 : 1))
    }
    return { rows, requests, truncated, error: errors.join(' · '), loading: indexed ? !index : !!requests.length }
  }, [expanded, folders, index, indexed, name, query, descending, foldersFirst])

  useEffect(() => {
    const batch = pending.current
    for (const relativePath of result.requests) {
      if (batch.has(relativePath)) continue
      batch.add(relativePath)
      invoke<Listing>('list_workspace', { id, relativePath }).catch(reason => new Error(String(reason))).then(value => {
        if (batch === pending.current) setFolders(previous => new Map(previous).set(relativePath, value))
      })
    }
  }, [id, result.requests])

  function refresh() {
    pending.current = new Set()
    setFolders(new Map())
    setIndex(undefined)
    setRevision(value => value + 1)
  }
  function toggle(path: string) {
    const next = new Set(expanded)
    if (next.has(path)) next.delete(path)
    else next.add(path)
    expand(next)
  }
  function reveal(path: string) {
    setFlat(false)
    expand(new Set([...expanded, ...ancestors(path)]))
  }
  return { ...result, indexed, memory, flat, setFlat, descending, setDescending, foldersFirst, setFoldersFirst,
    refresh, toggle, reveal, collapse: () => expand(new Set([''])) }
}
