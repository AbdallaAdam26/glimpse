import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { FileIcon } from './navigation/FileIcon'
import { HistorySections, type Section } from './history/HistorySections'
import { GitReview } from './gitReview/GitReview'
import { LocalRevisions } from './history/LocalRevisions'
import { Checkpoint } from './history/Checkpoint'
import { RecoveryDraft } from './history/RecoveryDraft'
import type { RecoveryState } from './history/useRecoveryDraft'
import { Revision } from './history/Revision'
import type { HistorySource } from './history/Restore'
import './history/history.css'

type Entry = { id: string; savedAt: number; size: number }

type Props = HistorySource & { path: string; recovery: RecoveryState }

export function History({ path, buffer, dirty, controls, recovery }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const [section, show] = useState<Section>(controls.initial ?? 'Session history')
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

  return <dialog ref={dialog} className="history" aria-labelledby="history-title" onClickCapture={event => {
    if (!(event.target instanceof Element)) return
    event.target.closest<HTMLButtonElement>('button.action:enabled')?.focus({ preventScroll: true })
  }} onCancel={event => {
    event.preventDefault()
    if (!controls.pending) controls.close()
  }}>
    <header>
      <FileIcon name="history" />
      <h2 id="history-title">{section}</h2>
      <bdi title={path}>{path.split(/[\\/]/).pop()}</bdi>
      <button ref={close} autoFocus className="action" aria-label="Close" title="Close (Esc)"
        disabled={controls.pending} onClick={controls.close}><FileIcon name="close" /></button>
    </header>
    <HistorySections active={section} pending={controls.pending} change={name => {
      controls.resetError()
      if (name === 'Recovery draft') recovery.dismiss()
      show(name)
    }} />
    <div className="history-content" key={section}>
      {section === 'Git' ? <GitReview key={path} path={path} buffer={buffer} dirty={dirty} />
        : section === 'Local revisions' ? <LocalRevisions key={path} path={path} buffer={buffer} dirty={dirty} controls={controls} />
        : section === 'Recovery draft' ? <RecoveryDraft recovery={recovery} path={path} buffer={buffer} dirty={dirty} controls={controls} />
        : section === 'Local checkpoint' ? <Checkpoint path={path} buffer={buffer} dirty={dirty} controls={controls} /> : <>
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
    </div>
  </dialog>
}
