import { useLayoutEffect, useRef } from 'react'

type Props = {
  dirty: boolean
  pending: boolean
  cancel: () => void
  confirm: () => void
}

export function ReloadConfirm({ dirty, pending, cancel, confirm }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return <dialog className="reload-confirm" ref={ref} aria-labelledby="reload-title" aria-describedby="reload-detail"
    onCancel={event => { event.preventDefault(); if (!pending) cancel() }}>
    <h2 id="reload-title">Reload from Disk?</h2>
    <p id="reload-detail">
      {dirty && <strong>Unsaved source edits will be discarded. </strong>}
      The reviewed disk text will replace the editor buffer and clear undo and redo history. This cannot be undone. Nothing will be written to disk.
    </p>
    <div className="choices">
      <button className="action" autoFocus disabled={pending} onClick={cancel}>Cancel</button>
      <button className="action danger" disabled={pending} onClick={confirm}>
        {pending ? 'Reloading…' : 'Confirm reload'}
      </button>
    </div>
  </dialog>
}
