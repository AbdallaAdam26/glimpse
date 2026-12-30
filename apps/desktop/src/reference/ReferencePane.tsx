import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { FileIcon } from '../navigation/FileIcon'
import type { Settings } from '../readerSettings'
import { supportsReading } from '../editor/languages'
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

type Level = 2 | 3 | 4

export function ReferencePane(props: Props) {
  const [level, setLevel] = useState<Level>(4)
  return <ReferenceSnapshot key={props.request.requestId} {...props} level={level} setLevel={setLevel} />
}

function ReferenceSnapshot({ id, path, current, request, size, settings, settled, refresh, close, level, setLevel }:
  Props & { level: Level; setLevel: (level: Level) => void }) {
  const [snapshot, setSnapshot] = useState<Snapshot | undefined>(request.initial)
  const [error, setError] = useState('')
  const pending = !snapshot && !error
  const pane = useRef<HTMLElement>(null)
  const { relativePath } = request.destination

  useEffect(() => {
    if (request.initial) return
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
      <div className="reference-title">
        <span title="Read-only"><FileIcon name="lock" /></span>
        <strong title={relativePath} dir="rtl"><bdi>{relativePath}</bdi></strong>
        <span>Read-only</span>
      </div>
      <div className="reference-actions">
        {supportsReading(relativePath) && <select aria-label="Reference reading level" value={level}
          disabled={!snapshot || !!error} onChange={event => setLevel(Number(event.target.value) as Level)}>
          <option value="2">Summary</option>
          <option value="3">Preview</option>
          <option value="4">Source</option>
        </select>}
        <button className="action" aria-disabled={pending} onClick={() => { if (!pending) refresh() }}>Refresh</button>
        <button className="action" aria-label="Close reference" title="Close reference" onClick={close} autoFocus><FileIcon name="close" /></button>
      </div>
    </header>
    {pending && <p role="status">Reading reference…</p>}
    {error && <p role="alert">{error}</p>}
    {snapshot && !error && <ReferenceEditor path={relativePath} text={snapshot.text} target={snapshot.target}
      onTargetResult={result} level={level} previewLines={settings.previewLines} display={settings.display}
      blockTreatment={settings.blockTreatment} focusDimming={settings.focusDimming} />}
  </section>
}
