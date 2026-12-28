import { foldedRanges, unfoldEffect } from '@codemirror/language'
import { EditorSelection, type EditorState, type StateEffect, Transaction } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { recordJump, travel } from './locationHistory'

function reveal(state: EditorState, selection: EditorSelection, scroll: StateEffect<unknown>) {
  const effects = [scroll]
  const folds = foldedRanges(state)
  if (!folds.size) return effects
  const positions = new Set(selection.ranges.flatMap(range => [range.anchor, range.head]))
  for (const pos of positions) {
    folds.between(pos, pos, (from, to) => {
      if (from <= pos && pos <= to) effects.push(unfoldEffect.of({ from, to }))
    })
  }
  return effects
}

export function jumpToLine(view: EditorView, line: number) {
  const { doc } = view.state
  if (!Number.isInteger(line) || line < 1 || line > doc.lines) return
  revealPosition(view, doc.line(line).from)
  view.focus()
}

export function revealPosition(view: EditorView, anchor: number, extra: StateEffect<unknown>[] = []) {
  const selection = EditorSelection.single(anchor)
  view.dispatch({
    selection,
    effects: [...reveal(view.state, selection, EditorView.scrollIntoView(anchor, { y: 'center' })), ...extra],
    annotations: [Transaction.addToHistory.of(false), recordJump(view, selection)],
  })
}

export function restoreLocation(view: EditorView, direction: 'back' | 'forward') {
  const step = travel(view, direction)
  if (!step) return
  const { selection, scroll, row } = step.target
  view.dispatch({
    selection,
    effects: reveal(view.state, selection, scroll),
    annotations: [Transaction.addToHistory.of(false), step.annotation],
  })
  if (row !== undefined) {
    view.coordsAtPos(selection.main.head)
    view.scrollDOM.scrollTop = view.lineBlockAt(selection.main.head).top - row
  }
}
