import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import type { Settings } from '../readerSettings'
import { ReferenceEditor } from '../editor/ReferenceEditor'

type Props = {
  id: string
  path: string
  relativePath: string
  size: number
  settings: Settings
  close: () => void
}

type Snapshot = { relativePath: string; text: string }

export function ReferencePane({ id, path, relativePath, size, settings, close }: Props) {
  const [revision, setRevision] = useState(0)
  const [text, setText] = useState<string>()
  const [error, setError] = useState(false)
  const pending = text === undefined && !error
  const pane = useRef<HTMLElement>(null)

  useEffect(() => {
    let active = true
    async function read() {
      try {
        const file = await invoke<Snapshot>('read_workspace_reference', { id, path, relativePath })
        if (!active) return
        if (file.relativePath !== relativePath || typeof file.text !== 'string' ||
            new TextEncoder().encode(file.text).length > 512 * 1024) throw Error()
        setText(file.text)
      } catch {
        if (active) setError(true)
      }
    }
    void read()
    return () => { active = false }
  }, [id, path, relativePath, revision])

  useLayoutEffect(() => {
    if (text !== undefined && pane.current?.contains(document.activeElement)) {
      pane.current.querySelector<HTMLElement>('.cm-content')?.focus()
    }
  }, [text])

  function refresh() {
    if (pending) return
    setText(undefined)
    setError(false)
    setRevision(value => value + 1)
  }

  return <section id="reference" ref={pane} data-reference="" aria-label="Read-only reference"
    style={{ flexBasis: size + '%' }}>
    <header>
      <strong title={relativePath} dir="rtl"><bdi>{relativePath}</bdi></strong>
      <span>Read-only</span>
      <button className="action" aria-disabled={pending} onClick={refresh}>Refresh</button>
      <button className="action" aria-label="Close reference" onClick={close} autoFocus>Close</button>
    </header>
    {pending && <p role="status">Reading reference…</p>}
    {error && <p role="alert">Couldn’t read this reference. Choose another eligible workspace text file up to 512 KiB or refresh to retry.</p>}
    {text !== undefined && <ReferenceEditor path={relativePath} text={text}
      display={settings.display} focusDimming={settings.focusDimming} />}
  </section>
}
