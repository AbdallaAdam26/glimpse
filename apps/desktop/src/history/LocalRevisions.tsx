import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ConfirmHistory } from './ConfirmHistory'
import { DraftPreview } from './DraftPreview'
import { Restore, type HistorySource } from './Restore'
import { byteCount } from './useLocalDraft'
import { maxBytes, maxEntries, useLocalRevisions } from './useLocalRevisions'

const timestamp = new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23' })

type Props = HistorySource & { path: string }

export function LocalRevisions({ path, buffer, dirty, controls }: Props) {
  const { list, entry, index, text, busy, error, message, select, reload, write, dismiss } = useLocalRevisions(path)
  const [choice, confirm] = useState<'save' | { id: string; label: string }>()
  const retrying = useRef(false)
  const picker = useRef<HTMLSelectElement>(null)
  const limitNotice = useRef<HTMLParagraphElement>(null)
  const saveButton = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (!retrying.current || !list || error) return
    retrying.current = false
    if (document.activeElement !== document.body) return
    const target = picker.current ?? limitNotice.current ?? saveButton.current
    target?.focus()
  }, [list, error])
  const result = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!choice) result.current?.focus()
  }, [error, message, choice])
  const bytes = useMemo(() => byteCount(buffer), [buffer])
  const labels = list?.entries.map((item, index, items) =>
    [index === 0 ? 'Newest' : '#' + (items.length - index), timestamp.format(item.savedAt), item.size.toLocaleString() + '\u00a0B'].join(' · '))
  const deleting = choice && choice !== 'save'
  const disabled = busy || controls.pending
  const limit = list && (list.entries.length >= maxEntries ? '10 revisions saved. Delete one to make room.'
    : bytes > maxBytes ? 'The editor text exceeds 2 MiB.'
    : list.total + bytes > maxBytes ? 'Not enough space. Delete revisions to make room.' : '')

  function ask(next: NonNullable<typeof choice>) {
    dismiss()
    confirm(next)
  }

  async function accept() {
    if (disabled || !choice || (!deleting && limit)) return
    controls.resetError()
    if (choice === 'save') await write({ text: buffer })
    else await write({ id: choice.id })
    confirm(undefined)
  }

  const save = <button ref={saveButton} className="action" disabled={disabled || !!limit} onClick={() => ask('save')}>Save local revision</button>

  return <>
    <div className="history-review">
      <p className="lifetime">Local plaintext until deleted. Per file · <span>{maxEntries} revisions and 2 MiB.</span>{' '}
        {list && !error && <span>{entry
          ? `${list.entries.length} of ${maxEntries} saved · ${list.total.toLocaleString()}\u00a0B used`
          : 'No revisions saved for this file.'}</span>}
      </p>
      {error ? <>
        <div tabIndex={-1} ref={result} role="alert">{error} Reload and review before retrying.</div>
        <button className="action" onClick={() => { retrying.current = true; reload() }}>Reload local revisions</button>
      </> : !list ? <p role="status">Loading local revisions…</p> : <>
        {limit && <p className="history-hint revision-limit" ref={limitNotice} tabIndex={-1}>{limit}</p>}
        {message && <div tabIndex={-1} ref={result} role="status">{message}</div>}
        {!entry ? save : <>
          <select ref={picker} aria-label="Local revision" value={entry.id} disabled={disabled} onChange={event => {
            controls.resetError()
            select(event.currentTarget.selectedIndex)
          }}>
            {list.entries.map((item, i) => <option key={item.id} value={item.id}>{labels?.[i]}</option>)}
          </select>
          {text === undefined ? <p role="status">Loading revision…</p> :
            <DraftPreview key={entry.id} kind="revision" path={path} buffer={buffer} disabled={disabled}
              snapshot={{ revision: list.revision, text, savedAt: entry.savedAt }}>{save}</DraftPreview>}
        </>}
      </>}
    </div>
    {!error && labels && entry && text !== undefined && <Restore key={'restore-' + entry.id} text={text} buffer={buffer} dirty={dirty} controls={controls}>
      <button className="action danger" disabled={disabled} onClick={() => ask({
        id: entry.id, label: labels[index],
      })}>Delete revision</button>
    </Restore>}
    {choice && <ConfirmHistory busy={busy} danger={deleting}
      title={deleting ? 'Delete local revision?' : 'Save local revision?'}
      details={deleting ? 'Delete “' + choice.label + '” permanently? Your editor stays unchanged.'
        : 'Store the entire editor text (' + bytes.toLocaleString() + ' UTF-8 bytes) as plaintext on this device until deleted? The source file stays unchanged.'}
      label={busy ? (deleting ? 'Deleting…' : 'Saving…') : deleting ? 'Delete permanently' : 'Save locally'}
      cancel={() => confirm(undefined)} accept={accept} />}
  </>
}
