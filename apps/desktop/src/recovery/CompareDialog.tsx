import { Component, lazy, Suspense, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { CopyStatus } from './RecoveryNotice'
import type { Recovery } from './useDiskRecovery'

const Comparison = lazy(async () => ({ default: (await import('../editor/DiskComparison')).DiskComparison }))

class ComparisonBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) return <p role="alert">Couldn’t display the differences. Your edits are still available.</p>
    return this.props.children
  }
}

function DiskRead({ path, buffer }: { path: string; buffer: string }) {
  const [disk, setDisk] = useState<string>()
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    invoke<string>('read_active_disk', { path }).then(text => {
      if (active) setDisk(text)
    }, reason => {
      if (active) setError('Couldn’t read the file on disk. ' + String(reason))
    })
    return () => { active = false }
  }, [path])

  if (error) return <p role="alert">{error}</p>
  if (disk === undefined) return <p role="status">Reading from disk…</p>
  if (disk === buffer) return <p role="status">The current buffer matches the file on disk.</p>
  return <Suspense fallback={<p role="status">Preparing comparison…</p>}>
    <Comparison path={path} disk={disk} buffer={buffer} />
  </Suspense>
}

type Props = { path: string; buffer: string; recovery: Recovery }

export function CompareDialog({ path, buffer, recovery }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [request, refresh] = useState(0)
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])

  return <dialog ref={dialog} className="compare-dialog" aria-labelledby="compare-heading"
    aria-describedby="compare-path" onCancel={event => { event.preventDefault(); recovery.close() }}>
    <header>
      <h2 id="compare-heading">Compare with Disk</h2>
      <span>Read-only</span>
      <button className="action" autoFocus onClick={recovery.close}>Close</button>
    </header>
    <div id="compare-path" title={path} dir="rtl"><bdi dir="ltr">{path}</bdi></div>
    <div className="comparison-body">
      <ComparisonBoundary key={request}>
        <DiskRead path={path} buffer={buffer} />
      </ComparisonBoundary>
    </div>
    <footer>
      <CopyStatus recovery={recovery} />
      <button className="action" onClick={() => refresh(value => value + 1)}>Refresh</button>
      {!recovery.readOnly && <button className="action" aria-disabled={recovery.copying} onClick={recovery.copy}>Save a Copy</button>}
    </footer>
  </dialog>
}
