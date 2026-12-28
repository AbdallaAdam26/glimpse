import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { Checkpoint } from './history/Checkpoint'
import { Revision } from './history/Revision'
import type { HistorySource } from './history/Restore'
import './history/history.css'

type Entry = { id: string; savedAt: number; size: number }

type Props = HistorySource & { path: string }

export function History({ path, buffer, dirty, controls }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const [checkpoint, showCheckpoint] = useState(false)
  const [entries, setEntries] = useState<Entry[]>()
  const [selected, select] = useState('')
  const [error, setError] = useState('')
  const id = selected || entries?.[0]?.id

  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])

  useEffect(() => {
    let active = true
    invoke<Entry[]>('list_history', { path }).then(
      value => { if (active) setEntries(value) },
      reason => { if (active) setError(String(reason)) },
    )
    return () => { active = false }
  }, [path])

  function cleared() {
    select('')
    setEntries([])
    requestAnimationFrame(() => close.current?.focus())
  }

  return <dialog ref={dialog} className="history" aria-labelledby="history-title" onCancel={event => {
    event.preventDefault()
    if (!controls.pending) controls.close()
  }}>
    <header>
      <h2 id="history-title">{checkpoint ? 'Local checkpoint' : 'Session history'}</h2>
      <button className="action history-switch" disabled={controls.pending} onClick={() => {
        controls.resetError()
        showCheckpoint(!checkpoint)
      }}>{checkpoint ? 'Session history' : 'Local checkpoint'}</button>
      <button ref={close} autoFocus className="action" disabled={controls.pending} onClick={controls.close}>Close</button>
    </header>
    {checkpoint ? <Checkpoint path={path} buffer={buffer} dirty={dirty} controls={controls} /> : <>
      <p className="lifetime">Up to 20 revisions · 32 MiB. Cleared when you open another file, open a replacement or quit Glimpse.</p>
      {error ? <p role="alert">Couldn’t load history. {error}</p>
        : !entries ? <p role="status">Loading history…</p>
        : !entries.length ? <p role="status">No saved revisions for this file.</p>
        : <>
          <select aria-label="Revision" value={id} disabled={controls.pending} onChange={event => {
            controls.resetError()
            select(event.target.value)
          }}>
            {entries.map(entry => <option key={entry.id} value={entry.id}>
              Before {new Date(entry.savedAt).toLocaleString()} · {entry.size.toLocaleString()} bytes
            </option>)}
          </select>
          {id && <Revision key={id} path={path} id={id} buffer={buffer} dirty={dirty}
            controls={controls} cleared={cleared} />}
        </>}
    </>}
  </dialog>
}
