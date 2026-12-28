import type { DiskStatus } from './useDiskStatus'
import type { Recovery } from './useDiskRecovery'
import './recovery.css'

export function CopyStatus({ recovery }: { recovery: Recovery }) {
  const { copying, feedback } = recovery
  return <span role={feedback?.failed ? 'alert' : 'status'}>
    {copying ? 'Saving a copy…' : feedback?.message}
  </span>
}

export function RecoveryNotice({ recovery, disk, busy }: { disk: DiskStatus; recovery: Recovery; busy: boolean }) {
  const { failure, feedback, copying, compare, copy, dismiss } = recovery
  if (!failure && !disk.message && (recovery.comparing || (!feedback && !copying))) return null
  return <div className="notice recovery">
    <div>
      {failure && <span role="alert">{failure}</span>}
      {disk.message && <span role="status">{disk.message}</span>}
      {!recovery.comparing && <CopyStatus recovery={recovery} />}
    </div>
    <div className="recovery-actions">
      {disk.retry && <button className="action" disabled={busy || disk.checking} onClick={disk.check}>Check again</button>}
      {!disk.retry && (failure || disk.compare) && <button className="action" aria-disabled={busy} onClick={() => { if (!busy) compare() }} aria-haspopup="dialog">Compare with Disk</button>}
      {!recovery.readOnly && (failure || feedback?.failed || disk.retry || disk.compare) && <button className="action" aria-disabled={busy}
        onClick={() => { if (!busy) void copy() }}>Save a Copy</button>}
      <button className="action" onClick={() => { disk.dismiss(); dismiss() }}>Dismiss</button>
    </div>
  </div>
}
