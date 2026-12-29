import { useMemo, useState } from 'react'
import { ConfirmHistory } from './ConfirmHistory'
import { DraftPreview } from './DraftPreview'
import { Restore, type HistorySource } from './Restore'
import { byteCount, draftLimit } from './useLocalDraft'
import type { RecoveryState } from './useRecoveryDraft'

type Props = HistorySource & { path: string; recovery: RecoveryState }

export function RecoveryDraft({ path, recovery, buffer, dirty, controls }: Props) {
  const { snapshot, busy, error, enabled, result, toggle, clear, reload } = recovery
  const [choice, confirm] = useState<'clear' | 'replace'>()
  const tooLarge = useMemo(() => byteCount(buffer) > draftLimit, [buffer])
  const disabled = busy || controls.pending
  const clearing = choice === 'clear'

  async function accept() {
    if (disabled) return
    if (clearing) await clear()
    else if (!controls.readOnly && !tooLarge) toggle(true)
    confirm(undefined)
  }

  return <>
    <div className="recovery-review">
      <p className="lifetime">For this open file only. After a pause in editing, store the entire unsaved text
        as plaintext in local app data (2 MiB maximum). One draft remains until replaced or cleared.
        Source and manual checkpoints stay unchanged.</p>
      {error ? <>
        <p role="alert">{error} Recovery stopped. Reload and review the latest draft before enabling again.</p>
        <button className="action" onClick={reload}>Reload recovery draft</button>
      </> : !snapshot ? <p role="status">Loading recovery draft…</p> : <>
        <div className="checkpoint-info">
          <span role="status">{busy ? clearing ? 'Clearing…' : 'Saving draft…'
            : enabled ? controls.readOnly ? 'Paused in read-only mode' : 'On · resumes after History closes'
            : result === 'cleared' ? 'Draft cleared · Off' : 'Off'}</span>
          <button className="action" disabled={disabled || (!enabled && (controls.readOnly || tooLarge))}
            onClick={() => {
              if (enabled) toggle(false)
              else if (snapshot.text === null) toggle(true)
              else confirm('replace')
            }}>{enabled ? 'Disable recovery' : 'Enable recovery'}</button>
        </div>
        {tooLarge && <p role="alert">This buffer exceeds the 2 MiB recovery limit.</p>}
        {recovery.oversized && !tooLarge && <p role="status">The last draft exceeded 2 MiB. Enable recovery to resume.</p>}
        {snapshot.text === null ? <p>No recovery draft for this file.</p> : <DraftPreview key={'preview-' + snapshot.revision} kind="recovery" path={path} snapshot={snapshot} buffer={buffer} disabled={disabled} />}
      </>}
    </div>
    {!error && snapshot && snapshot.text !== null && <Restore key={snapshot.revision} name="recovery draft" text={busy ? undefined : snapshot.text}
      buffer={buffer} dirty={dirty} controls={controls}>
      <button className="action" disabled={disabled} onClick={() => confirm('clear')}>Clear recovery draft</button>
    </Restore>}
    {choice && <ConfirmHistory busy={busy} danger
      title={clearing ? 'Clear recovery draft?' : 'Allow draft replacement?'}
      details={clearing ? 'Turn off recovery and permanently remove this draft. Your editor text stays intact.'
        : 'Your unsaved editor text will automatically replace this draft after History closes or when you next edit. The previous draft will be lost.'}
      label={clearing ? busy ? 'Clearing…' : 'Clear permanently' : 'Allow replacement'}
      accept={accept} cancel={() => confirm(undefined)} />}
  </>
}
