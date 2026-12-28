import { useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'

type Revision = { id: string; savedAt: number; size: number }

function Preview({ path, id }: { path: string; id: string }) {
  const [text, setText] = useState<string>()
  const [error, setError] = useState('')

  useEffect(() => {
    invoke<string>('read_history', { path, id }).then(setText, reason => setError(String(reason)))
  }, [path, id])

  if (error) return <p role="alert">Couldn’t read revision. {error}</p>
  if (text === undefined) return <p role="status">Loading revision…</p>
  if (!text) return <p>Empty file</p>
  return <pre tabIndex={0} aria-label="Revision preview">{text}</pre>
}

export function History({ path, close }: { path: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [entries, setEntries] = useState<Revision[]>()
  const [selected, select] = useState('')
  const [error, setError] = useState('')
  const id = selected || entries?.[0]?.id

  useEffect(() => {
    dialog.current!.showModal()
    invoke<Revision[]>('list_history', { path }).then(
      setEntries,
      reason => setError(String(reason)),
    )
  }, [path])

  return <dialog ref={dialog} className="history" aria-labelledby="history-title" onClose={close}>
    <header>
      <h2 id="history-title">Session history</h2>
      <span>Read-only</span>
      <button className="action" onClick={() => dialog.current?.close()}>Close</button>
    </header>
    <p className="lifetime">Cleared when you open another file or quit Glimpse.</p>
    {error ? <p role="alert">Couldn’t load history. {error}</p>
      : !entries ? <p role="status">Loading history…</p>
      : !entries.length ? <p>No saved revisions for this file.</p>
      : <>
        <select aria-label="Revision" value={id} onChange={event => select(event.target.value)}>
          {entries.map(entry => <option key={entry.id} value={entry.id}>
            Before {new Date(entry.savedAt).toLocaleString()} · {entry.size.toLocaleString()} bytes
          </option>)}
        </select>
        {id && <Preview key={id} path={path} id={id} />}
      </>}
  </dialog>
}
