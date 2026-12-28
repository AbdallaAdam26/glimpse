import { useLayoutEffect, useRef } from 'react'

type Props = {
  clearing: boolean
  busy: boolean
  cancel: () => void
  accept: () => void
}

export function ConfirmHistory({ clearing, busy, cancel, accept }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])

  return <dialog ref={dialog} className="confirm-history" aria-labelledby="confirm-title"
    aria-describedby="confirm-details" onCancel={event => {
      event.preventDefault()
      event.stopPropagation()
      if (!busy) cancel()
    }}>
    <h2 id="confirm-title">{clearing ? 'Clear all session revisions?' : 'Replace unsaved edits?'}</h2>
    <p id="confirm-details">{clearing
      ? 'This permanently clears this file’s session history. Your editor text, undo stack and notes stay intact.'
      : 'The selected revision will replace your unsaved edits. You can undo the restore. The file on disk stays unchanged until you save.'}</p>
    <div className="choices">
      <button className="action" disabled={busy} autoFocus onClick={cancel}>Cancel</button>
      <button className={'action' + (clearing ? ' danger' : '')} disabled={busy} onClick={accept}>
        {clearing ? busy ? 'Clearing…' : 'Clear all revisions' : 'Replace unsaved edits'}
      </button>
    </div>
  </dialog>
}
