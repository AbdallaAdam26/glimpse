import { copyLineDown, copyLineUp, indentLess, indentMore, isolateHistory, moveLineDown, moveLineUp, toggleComment } from '@codemirror/commands'
import { foldedRanges, unfoldEffect } from '@codemirror/language'
import { Transaction, type EditorState, type SelectionRange, type Text } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { reviewMessage } from './folds'

const edits = { toggleComment, moveLineUp, moveLineDown, copyLineUp, copyLineDown, indentMore, indentLess }
export type LineEdit = keyof typeof edits

export function isLineEdit(action: string): action is LineEdit {
  return Object.hasOwn(edits, action)
}

function selectedLines(doc: Text, range: SelectionRange) {
  return { first: doc.lineAt(range.from), last: doc.lineAt(range.empty ? range.to : range.to - 1) }
}

export function lineActions({ doc, selection }: EditorState) {
  const { ranges } = selection
  const up = doc.lineAt(ranges[0].from).number > 1
  const down = selectedLines(doc, ranges[ranges.length - 1]).last.number < doc.lines
  const outdent = ranges.some(range => {
    const { first, last } = selectedLines(doc, range)
    const lines = doc.iterLines(first.number, last.number + 1)
    while (!lines.next().done) {
      if (/^\s/.test(lines.value)) return true
    }
    return false
  })
  return { up, down, outdent }
}

function applyLineEdit(view: EditorView, action: LineEdit) {
  view.dispatch({ annotations: isolateHistory.of('before') })
  edits[action](view)
  view.dispatch({ annotations: isolateHistory.of('after') })
}

export function editLines(view: EditorView, action: LineEdit) {
  const { state } = view
  if (state.readOnly) return
  const { doc, selection } = state
  const folds = foldedRanges(state)
  const hidden = new Map<number, number>()
  const up = action === 'moveLineUp', down = action === 'moveLineDown'
  if (!folds.size && !up && !down) return applyLineEdit(view, action)
  for (const range of selection.ranges) {
    const { first, last } = selectedLines(doc, range)
    if ((up && first.number === 1) || (down && last.number === doc.lines)) return
    if (!folds.size) continue
    const start = up ? doc.line(first.number - 1).from : first.from
    const end = down ? doc.line(last.number + 1).to : last.to
    folds.between(start, end, (from, to) => { hidden.set(from, to) })
  }
  if (!hidden.size) return applyLineEdit(view, action)
  const affected = Array.from(hidden, ([from, to]) => ({ from, to }))
  view.dispatch({
    effects: [
      ...affected.map(range => unfoldEffect.of(range)),
      EditorView.announce.of(reviewMessage),
      EditorView.scrollIntoView(affected[0].from, { y: 'nearest' }),
    ],
    annotations: Transaction.addToHistory.of(false),
  })
}
