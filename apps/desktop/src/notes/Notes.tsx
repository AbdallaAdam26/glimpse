import { useLayoutEffect, useRef, useState } from 'react'
import { FileIcon } from '../navigation/FileIcon'
import { sameNoteScope, type NoteAnchor } from '../editor/noteAnchor'
import { NoteExport } from './NoteExport'
import { NoteForm } from './NoteForm'
import { NoteList } from './NoteList'
import { NoteIcon } from './NoteIcon'
import type { useNotes } from './useNotes'
import './notes.css'

type Props = {
  store: ReturnType<typeof useNotes>
  caret: NoteAnchor | null
  text: string
  jump: (line: number) => void
  close: () => void
}

const storage = 'Stored locally with a source line excerpt.'

export default function Notes({ store, caret, text, jump, close }: Props) {
  const { busy, ready, error, full, draft } = store

  const [current, setCurrent] = useState(false)
  const symbol = store.notes.length && caret && sameNoteScope(caret, caret) ? caret : null
  useLayoutEffect(() => {
    if (!symbol) setCurrent(false)
  }, [symbol])

  const panel = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (busy || document.activeElement !== document.body) return
    panel.current?.querySelector<HTMLElement>(draft ? 'textarea' : 'header button:enabled')?.focus()
  }, [busy, draft !== undefined])

  const exportFailed = !!draft && store.markdown.result?.failed
  useLayoutEffect(() => {
    if (busy) return
    const warning = error || store.changed || exportFailed
    const selector = warning ? '[role="alert"]' : '.note-anchor'
    panel.current?.querySelector(selector)?.scrollIntoView({ block: 'start' })
  }, [busy, error, store.changed, exportFailed, draft?.note.id])

  function create() {
    if (caret) store.setDraft({ note: { id: crypto.randomUUID(), kind: 'note', body: '', anchor: caret } })
  }

  const status = busy === 'saving' ? 'Saving notes…' : 'Loading notes…'
  const reload = <button className="action" type="button" onClick={store.reload}>Reload notes</button>
  const notices = <>
    {(draft || !store.notes.length) && <p className="note-storage">{storage}</p>}
    <NoteExport store={store} />
    {!busy && !caret && <p role="status">Can’t attach here. Try a nonblank line in a complete file.</p>}
    {!draft && busy && <p role="status">{status}</p>}
    {error && <p role="alert">{error}{!draft && reload}</p>}
    {!draft && full && <p role="status">Limit reached · 200 notes in this file.</p>}
  </>

  return <aside ref={panel} id="notes" aria-labelledby="notes-title" onKeyDown={event => {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      close()
    }
  }}>
    <header>
      <FileIcon name="notes" />
      <h2 id="notes-title">Notes</h2>
      {ready && !!store.notes.length && <span className="note-total" title={storage}>{store.notes.length}</span>}
      {draft && error && reload}
      {draft && busy && <small role="status">{status}</small>}
      {!draft && <button className="action note-primary" disabled={!ready || !caret || !!busy || full}
        onClick={create}>
        <NoteIcon name="add" />New{caret && ' · L' + caret.line}
      </button>}
      <button className="action" aria-label="Close notes" autoFocus={!draft} onClick={close} title="Close notes (Esc)">
        <FileIcon name="close" />
      </button>
    </header>
    {draft ? <NoteForm store={store} caret={caret}>{notices}</NoteForm> :
      <div className="note-scroll">
        {notices}
        {ready && <NoteList store={store} text={text} jump={jump} symbol={symbol}
          current={current} setCurrent={setCurrent} />}
      </div>}
  </aside>
}
