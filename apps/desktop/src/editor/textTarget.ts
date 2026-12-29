import { EditorSelection, Transaction, type Annotation, type EditorState, type Text } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { recordJump } from './locationHistory'

export type TextTarget = { line: number, column: number, query: string }
type MatchTarget = TextTarget & { wholeWord?: boolean }
export type TargetRequest = MatchTarget & { requestId: number }

const word = /[\p{L}\p{M}\p{N}\p{Pc}$\u200C\u200D]/u

function touchesWord(text: string, start: number, end: number) {
  const before = [...text.slice(Math.max(0, start - 2), start)].at(-1)
  const after = [...text.slice(end, end + 2)][0]
  return word.test(before ?? '') || word.test(after ?? '')
}

export function validQuery(query: string) {
  return typeof query === 'string' && query.length > 0 && query.length <= 128 &&
    !/[\r\n\uD800-\uDFFF]/u.test(query) && new TextEncoder().encode(query).length <= 128
}

export function matchTarget(doc: Text, { line, column, query, wholeWord }: MatchTarget, stale: string) {
  if (!validQuery(query)) return 'Use a nonempty, single-line search of up to 128 UTF-8 bytes.'
  if (!Number.isSafeInteger(line) || line < 1 || line > doc.lines ||
      !Number.isSafeInteger(column) || column < 1) return stale
  const row = doc.line(line)
  const start = column - 1
  const end = start + query.length
  if (end > row.length || !row.text.startsWith(query, start)) return stale
  if (wholeWord && touchesWord(row.text, start, end)) return stale
  return EditorSelection.single(row.from + start, row.from + end)
}

export function prepareSelection({ doc, selection }: EditorState, target: EditorSelection) {
  return (view: EditorView) => {
    if (view.compositionStarted || view.state.doc !== doc || !selection.eq(view.state.selection)) return
    selectTarget(view, target, recordJump(view, target))
  }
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
