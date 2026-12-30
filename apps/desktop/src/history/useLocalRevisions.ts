import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { draftError } from './draftError'
import { byteCount } from './useLocalDraft'

type Entry = { id: string; savedAt: number; size: number }
type Listing = { revision: string; entries: Entry[] }
export const maxEntries = 10
export const maxBytes = 2 * 1024 * 1024

function checked(list: Listing) {
  const ids = new Set<string>()
  let total = 0
  if (typeof list?.revision !== 'string' || !Array.isArray(list.entries) || list.entries.length > maxEntries) {
    throw Error('Invalid local revision list.')
  }
  for (const entry of list.entries) {
    if (typeof entry?.id !== 'string' || !entry.id || ids.has(entry.id) ||
      !Number.isSafeInteger(entry.savedAt) || !Number.isFinite(new Date(entry.savedAt).getTime()) ||
      !Number.isSafeInteger(entry.size) || entry.size < 0) {
      throw Error('Invalid local revision entry.')
    }
    total += entry.size
    if (total > maxBytes) throw Error('Invalid local revision size.')
    ids.add(entry.id)
  }
  return { ...list, total }
}

export function useLocalRevisions(path: string) {
  const [list, setList] = useState<ReturnType<typeof checked>>()
  const [index, setIndex] = useState(0)
  const [preview, setPreview] = useState<{ entry: Entry; text: string }>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const entry = list?.entries[index]
  const text = preview && preview.entry === entry ? preview.text : undefined

  useEffect(() => {
    if (list || error) return
    let active = true
    invoke<Listing>('list_local_revisions', { path }).then(checked).then(
      value => { if (active) setList(value) },
      reason => { if (active) setError(draftError('load', 'local revisions', reason)) },
    )
    return () => { active = false }
  }, [path, list, error])

  useEffect(() => {
    if (!entry || !list || error) return
    let active = true
    invoke<string>('read_local_revision', { path, revision: list.revision, id: entry.id }).then(value => {
      if (!active) return
      if (typeof value !== 'string' || byteCount(value) !== entry.size) throw Error('Unexpected revision text.')
      setPreview({ entry, text: value })
    }).catch(reason => {
      if (active) setError(draftError('read', 'local revision', reason))
    })
    return () => { active = false }
  }, [path, list, entry, error])

  function select(next: number) {
    setIndex(next)
    setPreview(undefined)
    setMessage('')
  }

  function reload() {
    select(0)
    setList(undefined)
    setError('')
  }

  async function write(change: { text: string } | { id: string }) {
    if (busy || error || !list || (entry && text === undefined)) return
    const deleting = 'id' in change
    if (deleting && change.id !== entry?.id) return
    const { revision } = list
    setBusy(true)
    try {
      const command = deleting ? 'delete_local_revision' : 'save_local_revision'
      const next = await invoke<Listing>(command, { path, revision, ...change })
      setList(checked(next))
      select(0)
      setMessage(deleting ? 'Local revision deleted.' : 'Local revision saved.')
    } catch (reason) {
      setError(draftError(deleting ? 'delete' : 'save', 'local revision', reason))
    } finally {
      setBusy(false)
    }
  }

  return { list, entry, index, text, busy, error, message, select, reload, write, dismiss: () => setMessage('') }
}
