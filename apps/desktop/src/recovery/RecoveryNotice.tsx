import { useLayoutEffect, useRef } from 'react'
import type { DiskStatus } from './useDiskStatus'
import type { Recovery, SaveFailure } from './useDiskRecovery'
import './recovery.css'

export function CopyStatus({ recovery }: { recovery: Recovery }) {
  const { copying, feedback } = recovery
  return <span role={feedback?.failed ? 'alert' : 'status'}>
    {copying ? 'Saving a copy…' : feedback?.message}
  </span>
}

function SaveFailureNotice({ path, reason }: SaveFailure) {
  const name = path.split(/[\\/]/).pop() || path
  return <>
    <span role="alert"><strong>Couldn’t save</strong>{reason && ' · ' + reason}</span>
    <details onKeyDown={event => {
      if (event.key !== 'Escape' || !event.currentTarget.open) return
      event.preventDefault()
      event.stopPropagation()
      event.currentTarget.open = false
      event.currentTarget.querySelector('summary')?.focus()
    }}>
      <summary aria-label={'Full path for ' + name}>
        <bdi>{name}</bdi>
      </summary>
      <div className="recovery-path" role="region" aria-label="Full path" tabIndex={0}>
        {path}
      </div>
    </details>
  </>
}

export function RecoveryNotice({ recovery, disk, busy }: { disk: DiskStatus; recovery: Recovery; busy: boolean }) {
  const { failure, feedback, copying, compare, copy, dismiss } = recovery
  const retrying = useRef(false)
  const actions = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!retrying.current || disk.checking) return
    retrying.current = false
    if (document.activeElement === document.body) actions.current?.querySelector('button')?.focus()
  }, [disk.checking, disk.message])
  if (!failure && !disk.message && (recovery.comparing || (!feedback && !copying))) return null

  function dismissNotice() {
    disk.dismiss()
    dismiss()
    if (!document.hasFocus() || document.querySelector('dialog[open]')) return
    const target = document.querySelector<HTMLElement>('#context[data-expanded] .diagram-size') ??
      document.querySelector<HTMLElement>('#primary-source [data-level="1"][aria-pressed=true], #primary-source .cm-content')
    target?.focus({ preventScroll: true })
  }

  return <div className="notice recovery">
    <div className="recovery-message">
      {failure && <SaveFailureNotice key={failure.path} {...failure} />}
      {disk.message && <span role="status" data-issue={disk.retry || disk.compare || undefined}>{disk.message}</span>}
      {!recovery.comparing && <CopyStatus recovery={recovery} />}
    </div>
    <div className="recovery-actions" ref={actions}>
      {disk.retry && <button className="action" aria-disabled={busy || disk.checking} onClick={event => {
        if (busy || disk.checking) return
        event.currentTarget.focus({ preventScroll: true })
        retrying.current = true
        recovery.clearFeedback()
        disk.check()
      }}>Check again</button>}
      {!disk.retry && (failure || disk.compare) && <button className="action" aria-disabled={busy} onClick={event => {
        if (busy) return
        event.currentTarget.focus({ preventScroll: true })
        compare()
      }} aria-haspopup="dialog">Compare with Disk</button>}
      {!recovery.readOnly && (failure || feedback?.failed || disk.retry || disk.compare) && <button className="action" aria-disabled={busy}
        onClick={event => {
          if (busy) return
          event.currentTarget.focus({ preventScroll: true })
          void copy()
        }}>Save a Copy</button>}
      <button className="action" onClick={dismissNotice}>Dismiss</button>
    </div>
  </div>
}
