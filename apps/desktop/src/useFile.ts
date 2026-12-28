import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import type { OpenMatch, SearchHit } from './search/search'
import type { NoteStatus } from './notes/model'
import { useDiskRecovery } from './recovery/useDiskRecovery'
import { useDiscardDialog } from './dialogs'

type DiskFile = { path: string; text: string }
type WorkspaceSource = { workspaceId: string; relativePath: string; searchHit?: SearchHit }
type BufferState = DiskFile & Partial<WorkspaceSource> & { id: number; initialText: string; original: string }

export function useFile(readOnly: boolean) {
  const [file, setFile] = useState<BufferState | null>(null)
  const hitId = useRef(0)
  const recovery = useDiskRecovery(file, readOnly)
  const [operation, setOperation] = useState<'Opening' | 'Saving' | null>(null)
  const busy = recovery.copying ? 'Copying' as const : operation
  const [error, setError] = useState('')
  const [noteStatus, setNoteStatus] = useState<NoteStatus>('clean')
  const pendingNotes = noteStatus === 'saving'
  const dirty = file !== null && file.text !== file.original
  const unsaved = dirty || noteStatus !== 'clean'
  const name = file?.path.split(/[\\/]/).pop() ?? ''
  const { prompt, confirmDiscard } = useDiscardDialog(name, unsaved, !!busy || pendingNotes, noteStatus === 'draft')
  const change = useCallback((text: string) => {
    setFile(current => current && { ...current, text })
  }, [])

  async function openDocument(load: () => Promise<DiskFile | null>, source?: WorkspaceSource) {
    if (!await confirmDiscard('Discard and open…')) return false
    setOperation('Opening')
    try {
      const next = await load()
      if (!next) return false
      recovery.dismiss()
      recovery.close()
      setNoteStatus('clean')
      setFile({ ...next, ...source, id: (file?.id ?? 0) + 1, initialText: next.text, original: next.text })
      setError('')
      return true
    } finally {
      setOperation(null)
    }
  }

  async function open() {
    if (!isTauri()) {
      setError('File access requires the desktop app. Start it with npm run tauri:dev.')
      return
    }
    try {
      await openDocument(() => invoke<DiskFile | null>('open_file'))
    } catch (reason) {
      setError(`Couldn’t open file. ${reason}`)
    }
  }

  function openWorkspaceFile(id: string, relativePath: string, searchHit?: SearchHit) {
    return openDocument(() => invoke<DiskFile>('open_workspace_file', { id, relativePath }),
      { workspaceId: id, relativePath, searchHit })
  }

  const openMatch: OpenMatch = (id, { relativePath, line, column }, query) => {
    if (busy || pendingNotes) return false
    const searchHit = { requestId: ++hitId.current, line, column, query }
    if (file?.workspaceId === id && file.relativePath === relativePath) {
      setFile(current => current?.id === file.id ? { ...current, searchHit } : current)
      return true
    }
    return openWorkspaceFile(id, relativePath, searchHit)
  }

  async function save() {
    if (readOnly || !file || !dirty || busy) return
    const { path, original, text } = file
    setOperation('Saving')
    try {
      await invoke('save_file', { path, original, text })
      recovery.dismiss()
      setFile(current => current && { ...current, original: text })
      setError('')
    } catch (reason) {
      setError('')
      recovery.failed(`Couldn’t save ${path}. ${reason}`)
    } finally {
      setOperation(null)
    }
  }

  const allowClose = useEffectEvent(() => confirmDiscard('Discard and close'))

  useEffect(() => {
    const listener = isTauri() && getCurrentWindow().onCloseRequested(async event => {
      if (!await allowClose()) event.preventDefault()
    })
    if (listener) listener.catch(reason => setError(`Close protection unavailable. ${reason}`))
    return () => {
      if (listener) void listener.then(unlisten => unlisten(), () => {})
    }
  }, [])

  useEffect(() => {
    if (!unsaved) return
    function guard(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [unsaved])

  return { file, recovery, busy, dirty, pendingNotes, setNoteStatus, open, openWorkspaceFile, openMatch, save, change, error, dismiss: () => setError(''), prompt }
}
