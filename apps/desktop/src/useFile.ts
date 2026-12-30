import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import type { OpenCaller, OpenMatch, SearchHit } from './search/search'
import type { NoteStatus } from './notes/model'
import { useDiskStatus } from './recovery/useDiskStatus'
import { useDiskRecovery } from './recovery/useDiskRecovery'
import { loadDocument, reloadDocument, type BufferState, type Source } from './document'
import type { WorkspaceLevel } from './useWorkspaceLevel'
import { useFileHistory, type Destination } from './navigation/useFileHistory'
import { useDiscardDialog } from './dialogs'

export function useFile(readOnly: boolean, workspaceLevel?: Pick<WorkspaceLevel, 'id' | 'wait'>) {
  const workspaceId = workspaceLevel?.id
  const [file, setFile] = useState<BufferState | null>(null)
  const hitId = useRef(0)
  const recovery = useDiskRecovery(file, readOnly)
  const operating = useRef(false)
  const restore = useRef<HTMLElement | null>(null)
  const [operation, setOperation] = useState<'Opening' | 'Creating' | 'Reloading' | 'Saving' | null>(null)
  const busy = recovery.copying ? 'Copying' as const : operation
  const [error, setError] = useState('')
  const disk = useDiskStatus(file?.path, !!busy, setError)
  const [noteStatus, setNoteStatus] = useState<NoteStatus>('clean')
  const pendingNotes = noteStatus === 'saving'
  const dirty = file !== null && file.text !== file.original
  const [sampleDirty, setSampleDirty] = useState(false)
  const unsaved = sampleDirty || dirty || noteStatus !== 'clean'
  const name = sampleDirty ? 'the temporary sample' : file?.path.split(/[\\/]/).pop() ?? ''
  const { prompt, confirmDiscard } = useDiscardDialog(name, unsaved, !!busy || pendingNotes, noteStatus === 'draft')
  const fileId = file?.id
  const change = useCallback((text: string) => {
    setFile(current => current && current.id === fileId ? { ...current, text } : current)
  }, [fileId])

  useLayoutEffect(() => {
    if (!operation && restore.current) {
      restore.current.focus({ preventScroll: true })
      restore.current = null
    }
  }, [operation])

  function activate(next: BufferState) {
    restore.current = null
    disk.dismiss()
    recovery.dismiss()
    recovery.close()
    setNoteStatus('clean')
    setFile(next)
    setError('')
  }

  const reloadBlocked = pendingNotes ? 'Wait for notes to finish saving.'
    : noteStatus === 'draft' ? 'Save or discard the note draft before reloading.'
    : file?.workspaceId && file.workspaceId !== workspaceId ? 'The original workspace is no longer active.'
    : undefined

  async function reload(reviewed: string) {
    if (!file || !recovery.comparing || operating.current || busy || reloadBlocked) {
      throw Error(reloadBlocked || 'File unavailable for reload.')
    }
    operating.current = true
    disk.invalidate()
    setOperation('Reloading')
    try {
      activate(await reloadDocument(file, reviewed))
    } finally {
      operating.current = false
      setOperation(null)
    }
  }

  const history = useFileHistory(workspaceId, file?.workspaceId === workspaceId ? file?.relativePath : undefined,
    async destination => workspaceId ? openDocument({ workspaceId, relativePath: destination.visit.path }, destination) : false, setError)

  async function openDocument(source: Source, destination?: Destination) {
    if (operating.current || busy || pendingNotes) return false
    operating.current = true
    const creating = source === 'new'
    try {
      if (!await confirmDiscard(creating ? 'Discard and create…' : 'Discard and open…')) return false
      const trigger = document.activeElement
      restore.current = trigger instanceof HTMLElement && (creating || trigger.closest('.workspace')) ? trigger : null
      disk.invalidate()
      setOperation(creating ? 'Creating' : 'Opening')
      if (typeof source === 'object') {
        if (!workspaceLevel || source.workspaceId !== workspaceId) throw Error('The workspace has changed.')
        await workspaceLevel.wait()
      }
      const next = await loadDocument(source, (fileId ?? 0) + 1)
      if (!next) {
        if (source === 'open') {
          setError('')
          if (!file) restore.current = document.querySelector('.start .open-file')
        }
        return false
      }
      if (next.peekPosition) next.peekPosition.level = history.active?.read()?.level
      if (next.workspaceId && next.relativePath) history.record(next.workspaceId, next.relativePath, destination)
      activate(next)
      return true
    } finally {
      operating.current = false
      setOperation(null)
    }
  }

  async function pick(source: 'open' | 'new') {
    if (source === 'new' && readOnly) return
    if (!isTauri()) {
      setError('File access requires the desktop app. Start it with npm run tauri:dev.')
      return
    }
    try {
      await openDocument(source)
    } catch (reason) {
      setError(`Couldn’t ${source === 'new' ? 'create' : 'open'} file. ${reason}`)
    }
  }

  function openWorkspaceFile(id: string, relativePath: string, searchHit?: SearchHit) {
    return openDocument({ workspaceId: id, relativePath, searchHit })
  }

  function openPeek(relativePath: string, imported: string) {
    if (!workspaceId || file?.workspaceId !== workspaceId || relativePath === file.relativePath) return
    openDocument({ workspaceId, relativePath, imported }).catch(reason => setError(`Couldn’t open ${relativePath}. ${reason}`))
  }

  const openMatch: OpenMatch = (id, { relativePath, line, column }, query, wholeWord) => {
    if (operating.current || busy || pendingNotes) return false
    const searchHit = { requestId: ++hitId.current, line, column, query, wholeWord }
    if (file?.workspaceId === id && file.relativePath === relativePath) {
      setFile(current => current?.id === file.id ? { ...current, searchHit } : current)
      return true
    }
    return openWorkspaceFile(id, relativePath, searchHit)
  }

  const openCaller: OpenCaller = async ({ relativePath, specifier, line, column, local }, reviewed, signal) => {
    if (signal.aborted || !file || !workspaceId || file.workspaceId !== workspaceId || dirty) return false
    return openDocument({
      workspaceId, relativePath, searchHit: { requestId: ++hitId.current, line, column, query: local },
      caller: { path: file.path, specifier, reviewed, signal },
    })
  }

  async function save() {
    if (readOnly || !file || !dirty || busy || operating.current) return
    operating.current = true
    restore.current = null
    const { path, original, text } = file
    disk.invalidate()
    setOperation('Saving')
    try {
      await invoke('save_file', { path, original, text })
      disk.saved()
      recovery.dismiss()
      setFile(current => current && { ...current, original: text })
      setError('')
    } catch (reason) {
      setError('')
      recovery.failed({ path, reason: String(reason) })
    } finally {
      operating.current = false
      setOperation(null)
    }
  }

  const allowClose = useEffectEvent(() => !operating.current && confirmDiscard('Discard and close'))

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

  return {
    sampleGuard: { setSampleDirty, confirmDiscard },
    visit: history.active, steps: history.steps, openPeek: busy || pendingNotes ? undefined : openPeek,
    file, recovery, reload, reloadBlocked, disk, busy, dirty, pendingNotes, setNoteStatus, openWorkspaceFile, openMatch, openCaller, save, change,
    open: () => pick('open'), create: () => pick('new'), error, dismiss: () => setError(''), prompt,
  }
}
