import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { resolveAnchor, sameNoteScope, type NoteAnchor } from '../editor/noteAnchor'
import { kinds, type Note } from './model'
import { NoteIcon } from './NoteIcon'
import type { useNotes } from './useNotes'

type Props = {
  store: ReturnType<typeof useNotes>
  symbol: NoteAnchor | null
  current: boolean
  setCurrent: (current: boolean) => void
  text: string
  jump: (line: number) => void
}

function useLocations(notes: Note[], text: string) {
  const version = useMemo(() => ({}), [notes, text])
  const [checked, setChecked] = useState<{ version: object; lines: Map<string, number | null> }>()
  const lines = checked?.version === version ? checked.lines : new Map<string, number | null>()

  useEffect(() => {
    if (!notes.length || notes.length > 20 || text.length * notes.length > 200000) return
    const timer = setTimeout(() => {
      const results = new Map(notes.map(note => [note.id, resolveAnchor(text, note.anchor)]))
      setChecked({ version, lines: results })
    }, 400)
    return () => clearTimeout(timer)
  }, [notes, text, version])

  function locate(note: Note) {
    if (lines.has(note.id)) return lines.get(note.id)
    const line = resolveAnchor(text, note.anchor)
    setChecked({ version, lines: new Map(lines).set(note.id, line) })
    return line
  }

  return { lines, locate }
}

export function NoteList({ store, symbol, current, setCurrent, text, jump }: Props) {
  const scope = current ? symbol : null
  const { notes, setDraft, busy } = store
  const [query, setQuery] = useState('')
  const [removing, setRemoving] = useState<Note>()
  useLayoutEffect(() => setRemoving(undefined), [scope])
  const { lines, locate } = useLocations(notes, text)
  const matches = useMemo(() => {
    const term = query.trim().toLowerCase()
    const visible = scope ? notes.filter(note => sameNoteScope(scope, note.anchor)) : notes
    if (!term) return visible
    return visible.filter(({ body, kind, anchor }) =>
      [body, kind, anchor.symbol, anchor.excerpt].some(part => part.toLowerCase().includes(term)))
  }, [query, notes, scope])

  if (!notes.length) return <p className="note-empty">
    <strong>No notes yet.</strong> Place the caret on a line, then choose New.
  </p>
  return <>
    <div className="note-row note-search">
      <input type="search" aria-label="Search notes" placeholder={symbol ? 'Search notes' : 'Search notes and excerpts'}
        onKeyDown={event => {
          if (event.key !== 'Escape' || event.nativeEvent.isComposing || (!query && !event.repeat)) return
          event.preventDefault()
          event.stopPropagation()
          setQuery('')
          setRemoving(undefined)
        }}
        value={query} onChange={event => { setQuery(event.target.value); setRemoving(undefined) }} />
      {symbol && <select aria-label="Note scope" aria-description={symbol.symbol} title={'Current symbol · ' + symbol.symbol}
        value={current ? 'current' : 'all'} onChange={event => setCurrent(event.target.value === 'current')}>
        <option value="all">All</option>
        <option value="current">Current symbol</option>
      </select>}
    </div>
    {!matches.length && <p role="status">{scope && !query.trim() ? 'No notes for this symbol.' : 'No matches.'}</p>}
    <ul>
      {matches.map(note => {
        const { id, anchor, body, kind } = note
        const line = lines.get(id)
        return <li key={id} data-kind={kind}>
          <div className="note-row">
            <strong>
              <NoteIcon name={kind} />
              {kinds[kind]}
            </strong>
            <button className="action note-primary" disabled={line === null}
              onClick={() => { const target = locate(note); if (target) jump(target) }}>
              {line ? 'Jump · L' + line : 'Saved L' + anchor.line + (line === null ? '' : ' · Jump')}
            </button>
          </div>
          {body && <div className="note-body">{body}</div>}
          {anchor.symbol && <small>{anchor.symbol}</small>}
          <code>{anchor.excerpt}</code>
          {line === null && <p role="status">Unresolved · No confident match. Place the caret, then choose Edit → Move to caret.</p>}
          <div className="note-row note-tools">
            {removing === note ? <>
              <button className="action danger" disabled={!!busy}
                onClick={() => { setRemoving(undefined); store.remove(note) }}>Confirm removal</button>
              <button className="action" disabled={!!busy} onClick={() => setRemoving(undefined)}>Keep</button>
            </> : <>
              <button className="action" disabled={!!busy}
                onClick={() => setDraft({ note, original: note })}>Edit</button>
              <button className="action" disabled={!!busy} onClick={() => setRemoving(note)}>Remove</button>
            </>}
          </div>
        </li>
      })}
    </ul>
  </>
}
