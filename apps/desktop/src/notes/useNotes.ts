import { useEffect, useLayoutEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { useNoteExport } from './useNoteExport'
import { checked, limit, sameNote, type Collection, type Draft, type Note, type NoteStatus } from './model'

export function loadNotes(path: string) {
  return invoke<Collection>('load_notes', { path }).then(checked)
}

export function useNotes(path: string, visible: boolean, report: (status: NoteStatus) => void) {
  const [collection, setCollection] = useState<Collection>()
  const [draft, setDraft] = useState<Draft>()
  const [busy, setBusy] = useState<'loading' | 'saving'>()
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const markdown = useNoteExport(path, collection, !!busy || !!error)
  const notes = collection?.notes ?? []
  const original = draft?.original
  const changed = !!original && !sameNote(original, notes.find(item => item.id === original.id))
  const full = notes.length >= limit
  const dirty = draft && (original ? !sameNote(draft.note, original)
    : draft.note.body.length > 0 || draft.note.kind !== 'note')
  const status: NoteStatus = busy === 'saving' ? 'saving' : dirty ? 'draft' : 'clean'

  useLayoutEffect(() => { report(status) }, [report, status])

  useEffect(() => {
    if (!visible || busy === 'saving') return
    let active = true
    setBusy('loading')
    setError('')
    loadNotes(path).then(result => {
      if (active) setCollection(result)
    }).catch(reason => {
      if (active) setError('Couldn’t load notes. ' + String(reason))
    }).finally(() => {
      if (active) setBusy(undefined)
    })
    return () => { active = false }
  }, [visible, path, refresh])

  async function write(next: Note[]) {
    if (!collection || busy || next.length > limit) return
    setBusy('saving')
    setError('')
    try {
      const update = checked({ revision: collection.revision, notes: next })
      const result = await invoke<Collection>('save_notes', { path, ...update })
      setCollection(checked(result))
      setDraft(undefined)
    } catch (reason) {
      setError('Couldn’t save notes. ' + String(reason))
    } finally {
      setBusy(undefined)
    }
  }

  function save() {
    if (!draft) return
    if (original && !changed) return write(notes.map(item => item.id === original.id ? draft.note : item))
    const note = changed ? { ...draft.note, id: crypto.randomUUID() } : draft.note
    if (!full) return write([...notes, note])
  }

  function remove(note: Note) {
    return write(notes.filter(item => item.id !== note.id))
  }

  return { notes, markdown, draft, setDraft, busy, error, full, changed, status, save, remove,
    ready: !!collection, reload: () => setRefresh(value => value + 1) }
}
