import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { DraftPreview } from './DraftPreview'
import { ConfirmHistory } from './ConfirmHistory'
import { Restore, type HistorySource } from './Restore'
import { byteCount, draftLimit, useLocalDraft } from './useLocalDraft'

const disclosure = 'One checkpoint per file, stored as plaintext in local app data until replaced or cleared.'
type Props = HistorySource & { path: string }

export function Checkpoint({ path, buffer, dirty, controls }: Props) {
  const { snapshot, busy, error, result: outcome, reload, write } = useLocalDraft(path, 'checkpoint')
  const message = outcome && 'Checkpoint ' + outcome + '.'
  const [choice, confirm] = useState<'save' | 'replace' | 'clear'>()
  const bytes = useMemo(() => byteCount(buffer), [buffer])
  const tooLarge = bytes > draftLimit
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
    confirm(undefined)
  }

  return <>
    <div className="history-review">
      <p className="lifetime">One local plaintext checkpoint per file, up to 2 MiB. Kept until replaced or cleared.</p>
      {(error || message) && <div tabIndex={-1} ref={result} role={error ? 'alert' : 'status'}>
        {error ? error + ' Your editor text is unchanged.' : message}
      </div>}
      {error ?
        <button className="action" onClick={reload}>Reload checkpoint</button>
        : !snapshot ? <p role="status">Loading checkpoint…</p> : <>
        <DraftPreview key={'preview-' + snapshot.revision} kind="checkpoint" path={path} snapshot={snapshot} buffer={buffer} disabled={disabled} />
        {tooLarge && <p role="alert">The editor contains {bytes.toLocaleString()} UTF-8 bytes. Checkpoints are limited to 2 MiB.</p>}
        {snapshot.text === null && <>
          <p>No checkpoint saved for this file.</p>
          <button className="action restore" disabled={disabled || tooLarge} onClick={() => ask('save')}>Save checkpoint</button>
        </>}
      </>}
    </div>
    {!error && snapshot && snapshot.text !== null && <Restore key={snapshot.revision} name="checkpoint" text={snapshot.text} buffer={buffer} dirty={dirty} controls={controls}>
      <button className="action" disabled={disabled} onClick={() => ask('clear')}>Clear checkpoint</button>
      <button className="action" disabled={disabled || tooLarge || buffer === snapshot.text}
        onClick={() => ask('replace')}>Replace checkpoint</button>
    </Restore>}
    {choice && <ConfirmHistory busy={busy} danger={clearing || replacing}
      title={clearing ? 'Clear local checkpoint?' : replacing ? 'Replace local checkpoint?' : 'Save local checkpoint?'}
      details={clearing ? 'This removes the saved draft permanently. Your editor text and session history stay intact.'
        : 'Save the entire editor text (' + bytes.toLocaleString() + ' UTF-8 bytes)? ' + disclosure +
          (replacing ? ' The previous checkpoint will be lost.' : '')}
      label={busy ? (clearing ? 'Clearing…' : 'Saving…') : clearing ? 'Clear permanently' : replacing ? 'Replace' : 'Save locally'}
      cancel={() => confirm(undefined)} accept={accept} />}
  </>
}
