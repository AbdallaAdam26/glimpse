import { useLayoutEffect, useRef, useState } from 'react'
import type { SymbolImport } from '../peek'
import type { Attachment, Workspace } from './attachment'
import { importedExcerpt } from './importedExcerpt'

type Props = {
  workspace: Workspace
  imports: SymbolImport[]
  paths: string[]
  finish: (item?: Attachment) => void
}

export function ImportChooser({ workspace, imports, paths, finish }: Props) {
  const [index, setIndex] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => pending.current?.abort(), [])

  async function include() {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      const item = await importedExcerpt(workspace, imports[index], controller.signal)
      if (controller.signal.aborted) return
      if (item && paths.includes(item.request.relativePath)) setError('Already attached: ' + item.request.relativePath + '. Remove its excerpt first.')
      else if (item) finish(item)
      else setError('No unique definition on separate whole lines in the expected module.')
    } catch {
      if (!controller.signal.aborted) setError('Couldn’t read this import. Choose another eligible workspace file up to 128 KiB.')
    } finally {
      pending.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <form className="import-chooser" onSubmit={event => {
    event.preventDefault()
    void include()
  }} onKeyDown={event => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    finish()
  }}>
    <label>Imported definition
      <select autoFocus disabled={busy} value={index} onChange={event => {
        setIndex(Number(event.target.value))
        setError('')
      }}>
        {imports.map(({ local, imported, specifier }, i) =>
          <option key={i} value={i}>{local}{local !== imported && ' (' + imported + ')'} · {specifier}</option>)}
      </select>
    </label>
    <div className="excerpt-hint">On disk · Whole lines · 128 KiB file limit</div>
    {error && <div role="alert">{error}</div>}
    {busy && <div role="status">Reading definition…</div>}
    <button className="action" aria-disabled={busy}>Include definition</button>
    <button className="action" type="button" onClick={() => finish()}>Cancel</button>
  </form>
}
