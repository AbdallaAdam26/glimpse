import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Comparison } from '../recovery/Comparison'
import { ConfirmHistory } from './ConfirmHistory'
import { Restore, type HistorySource } from './Restore'
import { byteCount, useCheckpoint } from './useCheckpoint'

const disclosure = 'One checkpoint per file, stored as plaintext in local app data until replaced or cleared.'
type Props = HistorySource & { path: string }

export function Checkpoint({ path, buffer, dirty, controls }: Props) {
  const { snapshot, busy, error, message, reload, write } = useCheckpoint(path)
  const [comparing, compare] = useState(false)
  const [choice, confirm] = useState<'save' | 'replace' | 'clear'>()
  const bytes = useMemo(() => byteCount(buffer), [buffer])
  const tooLarge = bytes > 2 * 1024 * 1024
  const clearing = choice === 'clear'
  const replacing = choice === 'replace'
  const disabled = busy || controls.pending

  const result = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    result.current?.focus()
  }, [message, error])

  function ask(action: NonNullable<typeof choice>) {
    controls.resetError()
    confirm(action)
  }

  async function accept() {
    if (!choice || disabled || (!clearing && tooLarge)) return
    await write(clearing ? null : buffer)
    compare(false)
    confirm(undefined)
  }

  return <>
    <p className="lifetime">{disclosure} 2 MiB maximum. Source stays unchanged.</p>
    {(error || message) && <div tabIndex={-1} ref={result} role={error ? 'alert' : 'status'}>
      {error ? error + ' Reload to review the latest checkpoint. Your editor text is unchanged.' : message}
    </div>}
    {error ?
      <button className="action" onClick={reload}>Reload checkpoint</button>
      : !snapshot ? <p role="status">Loading checkpoint…</p> : <>
      {snapshot.text !== null && <>
        <div className="checkpoint-info">
          <span>{new Date(snapshot.savedAt).toLocaleString()}</span>
          <button className="action" disabled={disabled || buffer === snapshot.text} aria-controls="checkpoint-content"
            onClick={() => compare(!comparing)}>{comparing ? 'Show preview' : 'Compare with editor'}</button>
        </div>
        {comparing ? <div className="checkpoint-diff" id="checkpoint-content">
          <Comparison baseline="checkpoint" path={path} disk={snapshot.text} buffer={buffer} />
        </div> : snapshot.text === '' ? <p id="checkpoint-content">Empty checkpoint</p>
          : <pre id="checkpoint-content" tabIndex={0} aria-label="Checkpoint preview">{snapshot.text.replace(/\r\n?/g, '\n')}</pre>}
      </>}
      {tooLarge && <p role="alert">The editor contains {bytes.toLocaleString()} UTF-8 bytes. Checkpoints are limited to 2 MiB.</p>}
      {snapshot.text === null ? <>
        <p>No checkpoint saved for this file.</p>
        <button className="action restore" disabled={disabled || tooLarge} onClick={() => ask('save')}>Save checkpoint</button>
      </> : <Restore key={snapshot.revision} checkpoint text={snapshot.text} buffer={buffer} dirty={dirty} controls={controls}>
        <button className="action" disabled={disabled} onClick={() => ask('clear')}>Clear checkpoint</button>
        <button className="action" disabled={disabled || tooLarge || buffer === snapshot.text}
          onClick={() => ask('replace')}>Replace checkpoint</button>
      </Restore>}
    </>}
    {choice && <ConfirmHistory busy={busy} danger={clearing || replacing}
      title={clearing ? 'Clear local checkpoint?' : replacing ? 'Replace local checkpoint?' : 'Save local checkpoint?'}
      details={clearing ? 'This removes the saved draft permanently. Your editor text and session history stay intact.'
        : 'Save the entire editor text (' + bytes.toLocaleString() + ' UTF-8 bytes)? ' + disclosure +
          (replacing ? ' The previous checkpoint will be lost.' : '')}
      label={busy ? (clearing ? 'Clearing…' : 'Saving…') : clearing ? 'Clear permanently' : replacing ? 'Replace' : 'Save locally'}
      cancel={() => confirm(undefined)} accept={accept} />}
  </>
}
