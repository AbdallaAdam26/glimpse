import { BrowserIcon, EntryIcon } from '../folders/BrowserIcon'
import { useLayoutEffect, useRef, useState } from 'react'
import { ConfirmHistory } from '../history/ConfirmHistory'
import { pinLimit, type Pin } from './pinSnapshot'
import { usePinSnapshot, type Operation } from './usePinSnapshot'
import './manager.css'

type Props = {
  id: string
  name: string
  snapshot: () => Pin[]
  restore: (pins: Pin[]) => void
  close: () => void
}

const confirmations = {
  save: ['Save workspace pins?', 'Replace any saved snapshot with the available session pins. Paths and positions are stored in plain text. If no files are available, this clears the saved list.', 'Save snapshot'],
  restore: ['Restore saved pins?', 'Replace this session’s pins with the saved paths and positions shown. Your open file, caret and notes stay unchanged.', 'Replace session pins'],
  forget: ['Forget saved pins?', 'Remove all saved pins for this workspace, including any unavailable files. This session’s pins stay unchanged.', 'Forget snapshot'],
}

function PinList({ title, pins, empty }: { title: string; pins: Pin[]; empty: string }) {
  return <section aria-label={title}>
    <h3>{title} <span>{pins.length} / {pinLimit}</span></h3>
    {!pins.length ? <p>{empty}</p> : <ol tabIndex={0} aria-label={title + ' files'}>
      {pins.map(({ path, position }) => <li key={path}>
        <EntryIcon name={path} /><bdi>{path}</bdi>
        {position && <small>Line {position.line} · Column {position.column} · Level {position.level}</small>}
      </li>)}
    </ol>}
  </section>
}

export function PinManager({ id, name, snapshot, restore, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const result = useRef<HTMLParagraphElement>(null)
  const [choice, confirm] = useState<Operation>()
  const { saved, busy, error, message, run, reload } = usePinSnapshot(id, restore)
  const session = snapshot()

  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])

  useLayoutEffect(() => {
    if (!choice) result.current?.focus()
  }, [choice, error, message])

  return <dialog ref={dialog} className="pin-manager" aria-labelledby="pins-title"
    onCancel={event => { event.preventDefault(); if (!busy) close() }}>
    <header>
      <h2 id="pins-title"><BrowserIcon icon="pin" />Workspace pins</h2>
      <button className="action" disabled={busy} onClick={close}>Close</button>
    </header>
    <p><bdi>{name}</bdi> · Pins stay in this session unless you save a snapshot. Only relative paths and positions are stored locally in plain text.</p>
    <div className="pin-lists">
      <PinList title="This session" pins={session} empty="Use Pin current file in Commands to start." />
      {saved && <PinList title="Saved snapshot" pins={saved.pins} empty="No saved pins available." />}
    </div>
    {error ? <>
      <p ref={result} tabIndex={-1} role="alert">{error}</p>
      <button className="action" onClick={reload}>Reload saved pins</button>
    </> : !saved ? <p role="status">Loading saved pins…</p> : <>
      <p>Missing or excluded files are skipped. Restoring pins opens no files.</p>
      {message && <p ref={result} tabIndex={-1} role="status">{message}</p>}
      <div className="choices">
        <button className="action danger" disabled={busy} onClick={() => confirm('forget')}>Forget saved pins</button>
        <button className="action" disabled={busy || !saved.pins.length} aria-label="Restore pins"
          onClick={() => confirm('restore')}>
          Restore<span className="pin-noun">pins</span>
        </button>
        <button className="action" disabled={busy || !session.length} aria-label="Save pins"
          onClick={() => confirm('save')}>
          Save<span className="pin-noun">pins</span>
        </button>
      </div>
    </>}
    {choice && <ConfirmHistory title={confirmations[choice][0]} details={confirmations[choice][1]}
      label={busy ? 'Working…' : confirmations[choice][2]} danger={choice === 'forget'} busy={busy}
      cancel={() => confirm(undefined)} accept={async () => {
        await run(choice, session)
        confirm(undefined)
      }} />}
  </dialog>
}
