import { EditorSelection, Transaction, type Annotation, type Text } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

export type TextTarget = { line: number, column: number, query: string }
export type TargetRequest = TextTarget & { requestId: number }

export function validQuery(query: string) {
  return typeof query === 'string' && query.length > 0 && query.length <= 128 &&
    !/[\r\n\uD800-\uDFFF]/u.test(query) && new TextEncoder().encode(query).length <= 128
}

export function matchTarget(doc: Text, { line, column, query }: TextTarget, stale: string) {
  if (!validQuery(query)) return 'Use a nonempty, single-line search of up to 128 UTF-8 bytes.'
  if (!Number.isSafeInteger(line) || line < 1 || line > doc.lines ||
      !Number.isSafeInteger(column) || column < 1) return stale
  const row = doc.line(line)
  const start = column - 1
  if (start + query.length > row.length || !row.text.startsWith(query, start)) return stale
  return EditorSelection.single(row.from + start, row.from + start + query.length)
}

export function selectTarget(view: EditorView, selection: EditorSelection, jump?: Annotation<unknown>) {
  const noHistory = Transaction.addToHistory.of(false)
  view.dispatch({
    selection,
    userEvent: 'select.search',
    effects: EditorView.scrollIntoView(selection.main, { y: 'center' }),
    annotations: jump ? [noHistory, jump] : noHistory,
  })
}
