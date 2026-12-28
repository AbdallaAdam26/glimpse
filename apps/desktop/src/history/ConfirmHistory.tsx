import { useLayoutEffect, useRef } from 'react'

type Props = {
  title: string
  details: string
  label: string
  danger?: boolean
  busy: boolean
  cancel: () => void
  accept: () => void
}

export function ConfirmHistory({ title, details, label, danger, busy, cancel, accept }: Props) {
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
    <h2 id="confirm-title">{title}</h2>
    <p id="confirm-details">{details}</p>
    <div className="choices">
      <button className="action" disabled={busy} autoFocus onClick={cancel}>Cancel</button>
      <button className={'action' + (danger ? ' danger' : '')} disabled={busy} onClick={accept}>
        {label}
      </button>
    </div>
  </dialog>
}
