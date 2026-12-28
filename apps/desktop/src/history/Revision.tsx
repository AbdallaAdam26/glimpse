import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ConfirmHistory } from './ConfirmHistory'
import type { useSessionHistory } from './useSessionHistory'

type Props = {
  path: string
  id: string
  buffer: string
  dirty: boolean
  controls: ReturnType<typeof useSessionHistory>['dialog']
  cleared: () => void
}

type Confirmation = { action: 'clear' } | { action: 'restore'; expected: string }

export function Revision({ path, id, buffer, dirty, controls, cleared }: Props) {
  const [text, setText] = useState<string>()
  const [readError, setReadError] = useState('')
  const [confirmation, confirm] = useState<Confirmation>()
  const [clearing, setClearing] = useState(false)
  const [error, setError] = useState('')
  const busy = clearing || controls.pending

  useEffect(() => {
    let active = true
    invoke<string>('read_history', { path, id }).then(value => {
      if (active) setText(value)
    }, reason => {
      if (active) setReadError('Couldn’t read revision. ' + String(reason))
    })
    return () => { active = false }
  }, [path, id])

  async function clear() {
    setClearing(true)
    try {
      await invoke('clear_history', { path })
      cleared()
    } catch (reason) {
      setError('Couldn’t clear history. ' + String(reason))
      setClearing(false)
      confirm(undefined)
    }
  }

  function apply(expected: string) {
    if (text === undefined || busy) return
    confirm(undefined)
    if (expected !== buffer) {
      setError('The editor changed. Review your edits before restoring.')
      return
    }
    controls.apply(text, expected)
  }

  function ask(choice: Confirmation) {
    controls.resetError()
    setError('')
    if (choice.action === 'restore' && !dirty) apply(choice.expected)
    else confirm(choice)
  }

  return <>
    {readError ? <p role="alert">{readError}</p>
      : text === undefined ? <p role="status">Loading revision…</p>
      : text === '' ? <p>Empty file</p>
      : <pre tabIndex={0} aria-label="Revision preview">{text.replace(/\r\n?/g, '\n')}</pre>}
    {(error || controls.error) && <p role="alert">{error || controls.error}</p>}
    {text !== undefined && <p className="history-hint" role="status">{controls.readOnly ? 'Enable editing to restore a revision.' : text === buffer
      ? 'This revision matches the editor.' : controls.pending ? 'Restoring…' : 'Restore changes the editor only. Save separately to write to disk.'}</p>}
    <div className="choices">
      <button className="action" disabled={busy} onClick={() => ask({ action: 'clear' })}>Clear history</button>
      <button className="action restore" disabled={controls.readOnly || busy || text === undefined || text === buffer}
        onClick={() => ask({ action: 'restore', expected: buffer })}>Restore to editor</button>
    </div>
    {confirmation && <ConfirmHistory clearing={confirmation.action === 'clear'} busy={busy}
      cancel={() => confirm(undefined)}
      accept={() => confirmation.action === 'clear' ? clear() : apply(confirmation.expected)} />}
  </>
}
