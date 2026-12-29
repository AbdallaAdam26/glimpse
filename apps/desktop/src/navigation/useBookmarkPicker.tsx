import { resolveAnchor } from '../editor/noteAnchor'
import type { Note } from '../notes/model'
import { loadNotes } from '../notes/useNotes'
import { Picker } from './Picker'
import { useBufferPicker, type Jump } from './useBufferPicker'

type Results = { bookmarks: Note[]; unresolved?: number }

export function useBookmarkPicker(path: string, text: string, jump: Jump) {
  const { open, close, report, result, select } = useBufferPicker<Results>(jump)

  function browse() {
    const receive = open()
    loadNotes(path).then(({ notes }) => {
      receive({ bookmarks: notes.filter(note => note.kind === 'bookmark') })
    }, () => receive(null))
  }

  const choices = result?.bookmarks.map(({ id, anchor, body }) => {
    const label = body.trim().replace(/\s+/g, ' ')
    const { symbol, excerpt, line } = anchor
    const [title = 'Bookmark', ...details] = [label, symbol, excerpt].filter(Boolean)
    const characters = Array.from(title)
    return {
      id,
      title: characters.length > 96 ? characters.slice(0, 96).join('') + '…' : title,
      keywords: title,
      detail: details.join(' · '),
      location: 'Saved L' + line,
      run: () => {
        const target = resolveAnchor(text, anchor)
        if (target === null) report?.({ bookmarks: result.bookmarks, unresolved: line })
        else select(target)
      },
    }
  }) ?? []

  const error = result === null ? 'Couldn’t load bookmarks. Reopen Go to Bookmark to retry.'
    : result?.unresolved ? `Saved L${result.unresolved} is unresolved. Use Notes to relocate the bookmark.` : undefined

  return {
    open: browse, close,
    picker: report && <Picker title="Go to Bookmark" placeholder="Search saved bookmarks" stacked
      choices={choices} close={close} busy={result === undefined ? 'Loading bookmarks…' : undefined}
      empty="No saved bookmarks in this file." error={error} />,
  }
}
