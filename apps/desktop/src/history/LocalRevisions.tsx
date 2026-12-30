import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ConfirmHistory } from './ConfirmHistory'
import { DraftPreview } from './DraftPreview'
import { Restore, type HistorySource } from './Restore'
import { byteCount } from './useLocalDraft'
import { maxBytes, maxEntries, useLocalRevisions } from './useLocalRevisions'

const timestamp = new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23' })

type Props = HistorySource & { path: string }

export function LocalRevisions({ path, buffer, dirty, controls }: Props) {
  const { list, entry, text, busy, error, message, select, reload, write } = useLocalRevisions(path)
  const [choice, confirm] = useState<'save' | { id: string; label: string }>()
  const result = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!choice) result.current?.focus()
  }, [error, message, choice])
  const bytes = useMemo(() => byteCount(buffer), [buffer])
  const deleting = choice && choice !== 'save'
  const disabled = busy || controls.pending
  const limit = list && (list.entries.length >= maxEntries ? '10 revisions saved. Delete one to make room.'
    : bytes > maxBytes ? 'The editor text exceeds 2 MiB.'
    : list.total + bytes > maxBytes ? 'Not enough space. Delete revisions to make room.' : '')

  async function accept() {
    if (disabled || !choice || (!deleting && limit)) return
    controls.resetError()
    if (choice === 'save') await write({ text: buffer })
    else await write({ id: choice.id })
    confirm(undefined)
  }

  const save = <button className="action" disabled={disabled || !!limit} onClick={() => confirm('save')}>Save local revision</button>

  return <>
    <div className="history-review">
      <p className="lifetime">Local plaintext until deleted. Limit per path · 10 revisions and 2 MiB.
        {list && !error && ' ' + list.entries.length + ' of 10 · ' + list.total.toLocaleString() + ' UTF-8 bytes.'}
      </p>
      {error ? <>
        <div tabIndex={-1} ref={result} role="alert">{error} Reload and review before retrying.</div>
        <button className="action" onClick={reload}>Reload local revisions</button>
      </> : !list ? <p role="status">Loading local revisions…</p> : <>
        {limit && <p className="history-hint">{limit}</p>}
        {message && <div tabIndex={-1} ref={result} role="status">{message}</div>}
        {!entry ? save : <>
          <select aria-label="Local revision" value={entry.id} disabled={disabled} onChange={event => {
            controls.resetError()
            select(event.currentTarget.selectedIndex)
          }}>
            {list.entries.map((item, i) => <option key={item.id} value={item.id}>
              {i === 0 ? 'Newest' : '#' + (list.entries.length - i)} · {timestamp.format(item.savedAt)} · {item.size} B
            </option>)}
          </select>
          {text === undefined ? <p role="status">Loading revision…</p> :
            <DraftPreview key={entry.id} kind="revision" path={path} buffer={buffer} disabled={disabled}
              snapshot={{ revision: list.revision, text, savedAt: entry.savedAt }}>{save}</DraftPreview>}
        </>}
      </>}
    </div>
    {!error && entry && text !== undefined && <Restore key={'restore-' + entry.id} text={text} buffer={buffer} dirty={dirty} controls={controls}>
      <button className="action danger" disabled={disabled} onClick={() => confirm({
        id: entry.id, label: new Date(entry.savedAt).toLocaleString() + ' · ' + entry.size.toLocaleString() + ' bytes',
      })}>Delete revision</button>
    </Restore>}
    {choice && <ConfirmHistory busy={busy} danger={deleting}
      title={deleting ? 'Delete local revision?' : 'Save local revision?'}
      details={deleting ? 'Permanently remove the revision from ' + choice.label + '? Your editor stays unchanged.'
        : 'Store the entire editor text (' + bytes.toLocaleString() + ' UTF-8 bytes) as plaintext on this device until deleted? The source file stays unchanged.'}
      label={busy ? (deleting ? 'Deleting…' : 'Saving…') : deleting ? 'Delete permanently' : 'Save locally'}
      cancel={() => confirm(undefined)} accept={accept} />}
  </>
}
