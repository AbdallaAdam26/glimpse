import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Settings } from '../readerSettings'
import { ReferenceEditor } from '../editor/ReferenceEditor'
import { ChangedTarget, readReference, type Request, type Snapshot } from './readReference'

type Props = {
  id: string
  path: string
  current: string
  request: Request
  size: number
  settings: Settings
  settled: (id: number) => void
  refresh: () => void
  close: () => void
}

export function ReferencePane({ id, path, current, request, size, settings, settled, refresh, close }: Props) {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [error, setError] = useState('')
  const pending = !snapshot && !error
  const pane = useRef<HTMLElement>(null)
  const { relativePath } = request.destination

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    readReference(id, path, current, request, signal).then(result => {
      if (!signal.aborted) setSnapshot(result)
    }, reason => {
      if (!signal.aborted) setError(reason instanceof ChangedTarget && request.destination.kind !== 'file'
        ? 'This target changed or could not be verified. Check Context again.'
        : 'Couldn’t read this reference. Choose another eligible workspace text file up to 512 KiB or refresh to retry.')
    }).finally(() => settled(request.requestId))
    return () => controller.abort()
  }, [id, path, current, request, settled])

  useLayoutEffect(() => {
    if (snapshot && pane.current?.contains(document.activeElement)) {
      pane.current.querySelector<HTMLElement>('.cm-content')?.focus()
    }
  }, [snapshot])

  function result(requestId: number, message?: string) {
    if (requestId === request.requestId && message) setError(message)
  }

  return <section id="reference" ref={pane} data-reference="" aria-label="Read-only reference"
    style={{ flexBasis: size + '%' }}>
    <header>
      <strong title={relativePath} dir="rtl"><bdi>{relativePath}</bdi></strong>
      <span>Read-only</span>
      <button className="action" aria-disabled={pending} onClick={() => { if (!pending) refresh() }}>Refresh</button>
      <button className="action" aria-label="Close reference" onClick={close} autoFocus>Close</button>
    </header>
    {pending && <p role="status">Reading reference…</p>}
    {error && <p role="alert">{error}</p>}
    {snapshot && !error && <ReferenceEditor path={relativePath} text={snapshot.text} target={snapshot.target}
      onTargetResult={result} previewLines={settings.previewLines} display={settings.display} focusDimming={settings.focusDimming} />}
  </section>
}
