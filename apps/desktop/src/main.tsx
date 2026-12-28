import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import folio from '../../../brand/silver-folio.svg'
import './shell.css'

const Editor = lazy(() => import('./editor/Editor'))

type DiskFile = { path: string; text: string }
type BufferState = DiskFile & { id: number; initialText: string; original: string }
const modifier = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+'

function focusEditor(workspace: HTMLElement | null) {
  workspace?.querySelector<HTMLElement>('[contenteditable="true"]')?.focus()
}

function App() {
  const [file, setFile] = useState<BufferState | null>(null)
  const [busy, setBusy] = useState<'Opening' | 'Saving' | null>(null)
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const [action, setAction] = useState('')
  const answer = useRef<(discard: boolean) => void>(() => {})
  const dirty = file !== null && file.text !== file.original
  const name = file?.path.split(/[\\/]/).pop() ?? ''
  const change = useCallback((text: string) => {
    setFile(current => current && { ...current, text })
  }, [])

  async function confirmDiscard(action: string) {
    const prompt = dialog.current!
    if (busy || prompt.open) return false
    if (!dirty) return true
    setAction(action)
    prompt.showModal()
    return new Promise<boolean>(resolve => { answer.current = resolve })
  }

  function respond(discard: boolean) {
    dialog.current?.close()
    answer.current(discard)
  }

  async function open() {
    if (!isTauri()) {
      setError('File access requires the desktop app. Start it with npm run tauri:dev.')
      return
    }
    if (!await confirmDiscard('Discard and open…')) return
    setBusy('Opening')
    try {
      const next = await invoke<DiskFile | null>('open_file')
      if (next) {
        setFile({ ...next, id: (file?.id ?? 0) + 1, initialText: next.text, original: next.text })
        setError('')
      }
    } catch (reason) {
      setError(`Couldn’t open file. ${reason}`)
    } finally {
      setBusy(null)
    }
  }

  async function save() {
    if (!file || !dirty || busy || dialog.current?.open) return
    const { path, original, text } = file
    setBusy('Saving')
    try {
      await invoke('save_file', { path, original, text })
      setFile(current => current && { ...current, original: text })
      setError('')
    } catch (reason) {
      setError(`Couldn’t save ${path}. ${reason} Copy your edits before reopening the file.`)
    } finally {
      setBusy(null)
    }
  }

  const allowClose = useEffectEvent(() => confirmDiscard('Discard and close'))
  const shortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || event.isComposing) return
    const key = event.key.toLowerCase()
    if (!['o', 's'].includes(key)) return
    event.preventDefault()
    if (!event.repeat) void (key === 'o' ? open() : save())
  })

  useEffect(() => {
    function keydown(event: KeyboardEvent) { shortcut(event) }
    window.addEventListener('keydown', keydown, true)
    const listener = isTauri() && getCurrentWindow().onCloseRequested(async event => {
      if (!await allowClose()) event.preventDefault()
    })
    if (listener) listener.catch(reason => setError(`Close protection unavailable. ${reason}`))
    return () => {
      window.removeEventListener('keydown', keydown, true)
      if (listener) void listener.then(unlisten => unlisten(), () => {})
    }
  }, [])

  useEffect(() => {
    if (!dirty) return
    function guard(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty])

  const opener = <button className="action" disabled={!!busy} onClick={open}>
    {file ? 'Open…' : busy ? 'Opening…' : 'Open file…'} <kbd>{modifier}O</kbd>
  </button>

  return <div className="shell">
    {file ? <>
      <header className="filebar">
        <div className="filepath" title={file.path}>
          <span dir="rtl"><bdi>{file.path.slice(0, -name.length)}</bdi></span>
          <strong>{name}</strong>
        </div>
        <span className="status" role="status">{busy ? busy + '…' : dirty ? 'Unsaved' : 'Saved'}</span>
        {opener}
        <button className="action" disabled={!dirty || !!busy} onClick={save}>Save <kbd>{modifier}S</kbd></button>
      </header>
      <Suspense fallback={<span role="status">Loading editor…</span>}>
        <main key={file.id} ref={focusEditor} className="workspace" inert={busy === 'Opening'}>
          <Editor key={file.id} initialText={file.initialText} path={file.path} onChange={change} />
        </main>
      </Suspense>
    </> : <main className="start">
      <img src={folio} width="84" height="84" alt="" />
      <h1>Glimpse</h1>
      {opener}
    </main>}
    {error && <div className="notice" role="alert">
      <span>{error}</span>
      <button className="action" onClick={() => setError('')}>Dismiss</button>
    </div>}
    <dialog onCancel={() => respond(false)} ref={dialog} aria-labelledby="question">
      <h2 id="question">Discard unsaved changes to {name}?</h2>
      <div className="choices">
        <button className="action" type="button" onClick={() => respond(false)} autoFocus>Cancel</button>
        <button className="action danger" type="button" onClick={() => respond(true)}>{action}</button>
      </div>
    </dialog>
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
