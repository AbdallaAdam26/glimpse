import { NoteIcon } from './NoteIcon'
import type { useNotes } from './useNotes'

export function NoteExport({ store }: { store: ReturnType<typeof useNotes> }) {
  const { run, pending, blocked, result } = store.markdown
  if (!store.notes.length) return null

  return <div className="note-export">
    <div className="note-row">
      <button type="button" className="action note-primary" aria-label="Export Markdown"
        aria-describedby="export-scope" title="Export Markdown"
        disabled={blocked} aria-disabled={blocked || pending} onClick={run}>
        <NoteIcon name="export" />
        Export<span> Markdown</span>
      </button>
      <small id="export-scope">All saved notes and excerpts. Drafts excluded.</small>
    </div>
    <small role="status">{pending ? 'Exporting notes…' : !result?.failed && result?.message}</small>
    {result?.failed && <p role="alert">{result.message}{' '}
      <button type="button" className="action" onClick={store.reload}>Reload notes</button>
    </p>}
  </div>
}
