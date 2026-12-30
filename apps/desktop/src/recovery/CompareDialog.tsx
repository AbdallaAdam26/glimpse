import { FileIcon } from '../navigation/FileIcon'
import { useLayoutEffect, useRef, useState } from 'react'
import { CopyStatus } from './RecoveryNotice'
import type { Recovery } from './useDiskRecovery'
import { Comparison } from './Comparison'
import { ReloadConfirm } from './ReloadConfirm'
import { useDiskReview } from './useDiskReview'

type Props = {
  path: string
  buffer: string
  recovery: Recovery
  dirty: boolean
  reload: (reviewed: string) => Promise<void>
  blocked?: string
  reloading: boolean
}

export function CompareDialog({ path, buffer, recovery, dirty, reload, blocked, reloading }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { disk, reviewed, error, displayRef, refresh } = useDiskReview(path, buffer)
  const refreshButton = useRef<HTMLButtonElement>(null)
  const [confirming, setConfirming] = useState(false)
  const [failure, setFailure] = useState('')
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])

  useLayoutEffect(() => {
    if (failure) refreshButton.current?.focus()
  }, [failure])

  async function confirm() {
    if (reviewed === undefined || reloading) return
    try {
      await reload(reviewed)
    } catch (reason) {
      const detail = String(reason).trimEnd()
      setFailure('Couldn’t reload. ' + detail + (/[.!?]$/.test(detail) ? ' ' : '. ') + 'Refresh to review again.')
      setConfirming(false)
    }
  }

  return <>
    <dialog ref={dialog} className="compare-dialog" aria-labelledby="compare-heading"
      aria-describedby="compare-path" onCancel={event => { event.preventDefault(); if (!confirming) recovery.close() }}>
      <header>
        <FileIcon name="file" />
        <h2 id="compare-heading">Compare with Disk</h2>
        <span><FileIcon name="lock" />Read-only</span>
        <button className="action" aria-label="Close" title="Close (Esc)" autoFocus disabled={reloading}
          onClick={recovery.close}><FileIcon name="close" /></button>
      </header>
      <div id="compare-path" title={path} dir="rtl"><bdi dir="ltr">{path}</bdi></div>
      <div className="comparison-body">
        {error ? <p role="alert">{error}</p>
          : disk === undefined ? <p role="status">Reading from disk…</p>
          : disk === buffer ? <p role="status">The editor matches {failure ? 'the reviewed snapshot' : 'the file on disk'}.</p>
          : <Comparison baseline={failure ? 'snapshot' : 'disk'} path={path} disk={disk} buffer={buffer} displayRef={displayRef} />}
      </div>
      {failure && <p role="alert">{failure}</p>}
      {blocked && reviewed !== undefined && <p role="status">{blocked}</p>}
      <footer>
        <CopyStatus recovery={recovery} />
        <button ref={refreshButton} className="action" disabled={reloading} onClick={event => {
          event.currentTarget.focus({ preventScroll: true })
          recovery.clearFeedback()
          setFailure('')
          refresh()
        }}>Refresh</button>
        {reviewed !== undefined && <button className="action" aria-haspopup="dialog"
          disabled={!!blocked || !!failure || recovery.copying || reloading} onClick={event => {
            event.currentTarget.focus({ preventScroll: true })
            recovery.clearFeedback()
            setConfirming(true)
          }}>
          Reload from Disk
        </button>}
        {!recovery.readOnly && <button className="action copy-source" aria-disabled={recovery.copying} disabled={reloading} onClick={event => {
          event.currentTarget.focus({ preventScroll: true })
          void recovery.copy()
        }}>Save a Copy</button>}
      </footer>
    </dialog>
    {confirming && <ReloadConfirm dirty={dirty} pending={reloading} cancel={() => setConfirming(false)} confirm={confirm} />}
  </>
}
