import { foldedRanges, unfoldEffect } from '@codemirror/language'
import { type StateEffect, Transaction } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

export function jumpToLine(view: EditorView, line: number) {
  const { state } = view
  if (!Number.isInteger(line) || line < 1 || line > state.doc.lines) return
  const anchor = state.doc.line(line).from
  const effects: StateEffect<unknown>[] = [EditorView.scrollIntoView(anchor, { y: 'center' })]
  foldedRanges(state).between(anchor, anchor, (from, to) => {
    if (from < anchor && anchor <= to) effects.push(unfoldEffect.of({ from, to }))
  })
  view.dispatch({ selection: { anchor }, effects, annotations: Transaction.addToHistory.of(false) })
  view.focus()
}
