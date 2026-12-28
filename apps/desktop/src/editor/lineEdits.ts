import { copyLineDown, copyLineUp, indentLess, indentMore, moveLineDown, moveLineUp, toggleComment } from '@codemirror/commands'
import { foldedRanges, unfoldEffect } from '@codemirror/language'
import { Transaction } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { reviewMessage } from './folds'

const edits = { toggleComment, moveLineUp, moveLineDown, copyLineUp, copyLineDown, indentMore, indentLess }
export type LineEdit = keyof typeof edits

export function isLineEdit(action: string): action is LineEdit {
  return Object.hasOwn(edits, action)
}

export function editLines(view: EditorView, action: LineEdit) {
  const { state } = view
  if (state.readOnly) return
  const { doc, selection } = state
  const folds = foldedRanges(state)
  const hidden = new Map<number, number>()
  const up = action === 'moveLineUp', down = action === 'moveLineDown'
  if (!folds.size && !up && !down) return edits[action](view)
  for (const range of selection.ranges) {
    const first = doc.lineAt(range.from)
    const last = doc.lineAt(range.empty ? range.to : range.to - 1)
    if ((up && first.number === 1) || (down && last.number === doc.lines)) return
    if (!folds.size) continue
    const start = up ? doc.line(first.number - 1).from : first.from
    const end = down ? doc.line(last.number + 1).to : last.to
    folds.between(start, end, (from, to) => { hidden.set(from, to) })
  }
  if (!hidden.size) return edits[action](view)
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
