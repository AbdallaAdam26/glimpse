import type { ReactNode } from 'react'
import type { NoteAnchor } from '../editor/noteAnchor'
import { bodyLimit, kinds, type Note } from './model'
import type { useNotes } from './useNotes'

type Props = { children: ReactNode; store: ReturnType<typeof useNotes>; caret: NoteAnchor | null }

export function NoteForm({ store, caret, children }: Props) {
  const draft = store.draft!
  const { note, original } = draft
  const { anchor, kind, body } = note
  const count = Array.from(body).length
  const tooLong = count > bodyLimit
  const blocked = store.full && (!original || store.changed)
  const disabled = !!store.busy || tooLong || blocked || (kind !== 'bookmark' && !body.trim())

  function edit(changes: Partial<Note>) {
    store.setDraft({ original, note: { ...note, ...changes } })
  }

  return <form onSubmit={event => { event.preventDefault(); if (!disabled) store.save() }}
    onKeyDown={event => {
      if ((event.key === 'Enter' || event.key.toLowerCase() === 's') && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
        event.preventDefault()
        if (!disabled) store.save()
      }
    }}>
    <div className="note-scroll">
      {children}
      <div className="note-row note-anchor">
        <select aria-label="Kind" value={kind} disabled={!!store.busy}
          onChange={event => edit({ kind: event.target.value as Note['kind'] })}>
          {Object.entries(kinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <span>L{anchor.line} {anchor.symbol}</span>
        <code>{anchor.excerpt}</code>
      </div>
      <textarea aria-label="Note text" autoFocus readOnly={!!store.busy} rows={4}
        placeholder={kind === 'bookmark' ? 'Optional label' : kind === 'question' ? 'Ask a question…' : 'Write a note…'}
        value={body} aria-invalid={tooLong} aria-describedby="note-count"
        onChange={event => edit({ body: event.target.value })} />
      <div className="note-row">
        <button className="action" type="button" disabled={!caret || !!store.busy}
          onClick={() => caret && edit({ anchor: caret })}>Move to caret{caret && ' · L' + caret.line}</button>
        <small id="note-count" role={tooLong ? 'alert' : undefined}>{count} / {bodyLimit}</small>
      </div>
      {store.changed && <p role="alert">This entry changed or was removed elsewhere. Save your draft separately to keep both versions.</p>}
      {blocked && <p role="alert">This file already has 200 entries. Copy your draft before discarding it.</p>}
    </div>
    <div className="note-row note-actions">
      <button className="action" type="button" disabled={!!store.busy}
        onClick={() => store.setDraft(undefined)}>Discard draft</button>
      <button className="action note-primary" disabled={disabled}>{store.changed ? 'Save as new' : 'Save note'}</button>
    </div>
  </form>
}
