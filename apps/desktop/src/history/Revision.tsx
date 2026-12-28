import { useEffect, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { Restore, type HistorySource } from './Restore'
import { ConfirmHistory } from './ConfirmHistory'

type Props = HistorySource & {
  path: string
  id: string
  cleared: () => void
}

export function Revision({ path, id, buffer, dirty, controls, cleared }: Props) {
  const [text, setText] = useState<string>()
  const [readError, setReadError] = useState('')
  const [confirmation, confirm] = useState(false)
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
      confirm(false)
    }
  }

  return <>
    {readError ? <p role="alert">{readError}</p>
      : text === undefined ? <p role="status">Loading revision…</p>
      : text === '' ? <p>Empty file</p>
      : <pre tabIndex={0} aria-label="Revision preview">{text.replace(/\r\n?/g, '\n')}</pre>}
    {error && <p role="alert">{error}</p>}
    <Restore text={text} buffer={buffer} dirty={dirty} controls={controls}>
      <button className="action" disabled={busy} onClick={() => {
        controls.resetError()
        setError('')
        confirm(true)
      }}>Clear history</button>
    </Restore>
    {confirmation && <ConfirmHistory title="Clear all session revisions?" danger busy={busy}
      details="This permanently clears this file’s session history. Your editor text, undo stack and notes stay intact."
      label={clearing ? 'Clearing…' : 'Clear all revisions'} cancel={() => confirm(false)} accept={clear} />}
  </>
}
