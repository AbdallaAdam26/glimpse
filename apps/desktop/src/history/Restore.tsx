import { useState, type ReactNode } from 'react'
import { ConfirmHistory } from './ConfirmHistory'
import type { useSessionHistory } from './useSessionHistory'

export type HistorySource = {
  buffer: string
  dirty: boolean
  controls: ReturnType<typeof useSessionHistory>['dialog']
}

type Props = HistorySource & { text?: string; checkpoint?: boolean; children: ReactNode }

export function Restore({ text, buffer, dirty, controls, checkpoint, children }: Props) {
  const [expected, confirm] = useState<string>()
  const [error, setError] = useState('')
  const name = checkpoint ? 'checkpoint' : 'revision'
  const disabled = controls.readOnly || controls.pending || text === undefined || text === buffer

  function apply(before: string) {
    confirm(undefined)
    if (before !== buffer) return setError('The editor changed. Review your edits before restoring.')
    if (!disabled && text !== undefined) controls.apply(text, before)
  }

  return <>
    {(error || controls.error) && <p role="alert">{error || controls.error}</p>}
    {text !== undefined && <p className="history-hint" role="status">{controls.readOnly ? 'Enable editing to restore a ' + name + '.' : text === buffer
      ? 'This ' + name + ' matches the editor.' : controls.pending ? 'Restoring…' : 'Restore changes the editor only. Save separately to write to disk.'}</p>}
    <div className="choices">
      {children}
      <button className="action restore" disabled={disabled} onClick={() => {
        controls.resetError()
        setError('')
        if (dirty) confirm(buffer)
        else apply(buffer)
      }}>Restore to editor</button>
    </div>
    {expected !== undefined && <ConfirmHistory title="Replace unsaved edits?" busy={controls.pending}
      details={'The selected ' + name + ' will replace your unsaved edits. You can undo the restore. The file on disk stays unchanged until you save.'}
      label="Replace unsaved edits" cancel={() => confirm(undefined)} accept={() => apply(expected)} />}
  </>
}
