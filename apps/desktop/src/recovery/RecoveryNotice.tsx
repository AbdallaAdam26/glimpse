import type { Recovery } from './useDiskRecovery'
import './recovery.css'

export function CopyStatus({ recovery }: { recovery: Recovery }) {
  const { copying, feedback } = recovery
  return <span role={feedback?.failed ? 'alert' : 'status'}>
    {copying ? 'Saving a copy…' : feedback?.message}
  </span>
}

export function RecoveryNotice({ recovery, busy }: { recovery: Recovery; busy: boolean }) {
  const { failure, feedback, copying, compare, copy, dismiss } = recovery
  if (!failure && (recovery.comparing || (!feedback && !copying))) return null
  return <div className="notice recovery">
    <div>
      {failure && <span role="alert">{failure}</span>}
      {!recovery.comparing && <CopyStatus recovery={recovery} />}
    </div>
    <div className="recovery-actions">
      {failure && <button className="action" aria-disabled={busy} onClick={() => { if (!busy) compare() }} aria-haspopup="dialog">Compare with Disk</button>}
      {!recovery.readOnly && (failure || feedback?.failed) && <button className="action" aria-disabled={busy}
        onClick={() => { if (!busy) void copy() }}>Save a Copy</button>}
      <button className="action" onClick={dismiss}>Dismiss</button>
    </div>
  </div>
}
