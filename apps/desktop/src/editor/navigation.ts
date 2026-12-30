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

export function jumpToLine(view: EditorView, line: number, offset?: number) {
  const { doc } = view.state
  if (!Number.isInteger(line) || line < 1 || line > doc.lines) return
  const row = doc.line(line)
  if (offset !== undefined && (!Number.isInteger(offset) || offset < row.from || offset > row.to ||
      (offset > row.from && offset < row.to && /[\uD800-\uDBFF][\uDC00-\uDFFF]/.test(doc.sliceString(offset - 1, offset + 1))))) return
  const target = offset ?? row.from
  const word = offset === undefined ? null : view.state.wordAt(target)
  const end = word?.from === target ? Math.min(word.to, target + 24) : undefined
  revealPosition(view, target, [], end)
  view.coordsAtPos(target)
  view.focus()
}

export function revealPosition(view: EditorView, anchor: number, extra: StateEffect<unknown>[] = [], scrollFrom?: number) {
  const selection = EditorSelection.single(anchor)
  const scroll = scrollFrom === undefined
    ? EditorView.scrollIntoView(anchor, { y: 'center' })
    : EditorView.scrollIntoView(EditorSelection.range(scrollFrom, anchor), { y: 'center', xMargin: 8 })
  view.dispatch({
    selection,
    effects: [...reveal(view.state, selection, scroll), ...extra],
    annotations: [Transaction.addToHistory.of(false), recordJump(view, selection)],
  })
}

export function restoreLocation(view: EditorView, direction: 'back' | 'forward', distance = 1) {
  const step = travel(view, direction, distance)
  if (!step) return false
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
  return true
}
