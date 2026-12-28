import { useLayoutEffect, useRef, type RefObject } from 'react'
import { EditorSelection, Transaction, type Text } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { recordJump } from './locationHistory'

type SearchHit = { requestId: number; line: number; column: number; query: string }

export type SearchHitProps = {
  searchHit?: SearchHit
  onSearchHitResult?: (requestId: number, error?: string) => void
}

const stale = 'The search result no longer matches this buffer. Search again.'

function match(doc: Text, { line, column, query }: SearchHit) {
  if (typeof query !== 'string' || !query.length || query.length > 128 ||
      /[\r\n\uD800-\uDFFF]/u.test(query) || new TextEncoder().encode(query).length > 128) {
    return 'Use a nonempty, single-line search of up to 128 UTF-8 bytes.'
  }
  if (!Number.isSafeInteger(line) || line < 1 || line > doc.lines ||
      !Number.isSafeInteger(column) || column < 1) return stale
  const row = doc.line(line)
  const start = column - 1
  if (start + query.length > row.length || !row.text.startsWith(query, start)) return stale
  return EditorSelection.single(row.from + start, row.from + start + query.length)
}

export function useSearchHit(
  editor: RefObject<EditorView | null>,
  jump: (command: (view: EditorView) => void) => void,
  { searchHit, onSearchHitResult }: SearchHitProps,
) {
  const last = useRef<number | undefined>(undefined)
  useLayoutEffect(() => {
    if (!searchHit || !editor.current || searchHit.requestId === last.current) return
    const { requestId } = searchHit
    last.current = requestId
    const { doc } = editor.current.state
    const selection = match(doc, searchHit)
    if (typeof selection === 'string') return void onSearchHitResult?.(requestId, selection)
    if (editor.current.composing) return void onSearchHitResult?.(requestId, 'Finish typing before opening this result.')
    jump(view => {
      if (view.state.doc !== doc) return onSearchHitResult?.(requestId, stale)
      view.dispatch({
        selection,
        userEvent: 'select.search',
        effects: EditorView.scrollIntoView(selection.main, { y: 'center' }),
        annotations: [Transaction.addToHistory.of(false), recordJump(view, selection)],
      })
      onSearchHitResult?.(requestId)
    })
  }, [searchHit?.requestId])
}
