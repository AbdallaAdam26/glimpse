import { Transaction, type EditorState, type Text } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import type { PreviewLines } from './preview'
import { readingLevel, type Level } from './reading'

export type ReadingPosition = { line: number, column: number, level: Level }

export function validPosition(position?: ReadingPosition) {
  if (position && Number.isSafeInteger(position.line) && Number.isSafeInteger(position.column) &&
      position.line > 0 && position.column > 0 && [1, 2, 3, 4].includes(position.level)) return position
}

function offset(doc: Text, position: ReadingPosition) {
  const row = doc.line(Math.min(position.line, doc.lines))
  let column = Math.min(position.column - 1, row.length)
  if (column > 0 && /[\uD800-\uDBFF]/.test(row.text[column - 1]) && /[\uDC00-\uDFFF]/.test(row.text[column])) {
    column--
  }
  return row.from + column
}

export function openingState(state: EditorState, level: Level, position?: ReadingPosition, limit?: PreviewLines) {
  const anchor = position && offset(state.doc, position)
  const folded = level === 4 ? state : readingLevel(state, level, anchor, limit).state
  if (anchor === undefined) return { state: folded }
  return {
    state: folded.update({ selection: { anchor }, annotations: Transaction.addToHistory.of(false) }).state,
    scrollTo: EditorView.scrollIntoView(anchor, { y: 'center' }),
  }
}

export function positionUpdates() {
  let last: ReadingPosition | undefined
  let report: ((position: ReadingPosition) => void) | undefined
  let level: Level

  function refresh(state: EditorState) {
    if (!report) return
    const { head } = state.selection.main
    const row = state.doc.lineAt(head)
    const column = head - row.from + 1
    if (last?.line === row.number && last.column === column && last.level === level) return
    last = { line: row.number, column, level }
    report(last)
  }

  function listen(state: EditorState, current: Level, callback?: (position: ReadingPosition) => void) {
    level = current
    report = callback
    if (!report) last = undefined
    refresh(state)
    return () => { report = undefined }
  }

  return { listen, refresh }
}
