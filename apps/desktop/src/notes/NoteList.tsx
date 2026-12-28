import { useEffect, useMemo, useState } from 'react'
import { resolveAnchor } from '../editor/noteAnchor'
import { kinds, type Note } from './model'
import type { useNotes } from './useNotes'

type Props = {
  store: ReturnType<typeof useNotes>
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

export function NoteList({ store, text, jump }: Props) {
  const { notes, setDraft, busy } = store
  const [query, setQuery] = useState('')
  const [removing, setRemoving] = useState<Note>()
  const { lines, locate } = useLocations(notes, text)
  const matches = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return notes
    return notes.filter(({ body, kind, anchor }) =>
      [body, kind, anchor.symbol, anchor.excerpt].some(part => part.toLowerCase().includes(term)))
  }, [query, notes])

  if (!notes.length) return <p>No notes yet. Place the caret on a line, then choose New.</p>
  return <>
    <input type="search" aria-label="Search notes" placeholder="Search notes and excerpts"
      value={query} onChange={event => { setQuery(event.target.value); setRemoving(undefined) }} />
    {!matches.length && <p role="status">No matches.</p>}
    <ul>
      {matches.map(note => {
        const { id, anchor, body, kind } = note
        const line = lines.get(id)
        return <li key={id}>
          <div className="note-row">
            <strong>{kinds[kind]}</strong>
            <button className="action note-primary" disabled={line === null}
              onClick={() => { const target = locate(note); if (target) jump(target) }}>
              {line ? 'Jump · L' + line : 'Saved L' + anchor.line + (line === null ? '' : ' · Jump')}
            </button>
          </div>
          {body && <div className="note-body">{body}</div>}
          {anchor.symbol && <small>{anchor.symbol}</small>}
          <code>{anchor.excerpt}</code>
          {line === null && <p role="status">Unresolved · No confident match. Place the caret, then choose Edit → Move to caret.</p>}
          <div className="note-row">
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
