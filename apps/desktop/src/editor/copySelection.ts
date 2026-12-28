import { foldedRanges } from '@codemirror/language'
import { Transaction, type EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { commandFeedback, feedback } from './commandFeedback'
import { serialize } from './endings'

function visibleSource(state: EditorState, from: number, to: number) {
  const parts: string[] = []
  let cursor = from
  let omitted = 0
  let scanned = 0
  function append(end: number) {
    if (cursor >= end) return
    const source = serialize(state, cursor, end)
    const previous = parts.at(-1)
    if (previous && !/[\r\n]$/.test(previous) && !/^[\r\n]/.test(source)) parts.push('\n')
    parts.push(source)
  }
  for (const fold = foldedRanges(state).iter(from); fold.value && fold.from < to; fold.next()) {
    if (++scanned > 4096) return
    if (fold.to <= cursor) continue
    append(fold.from)
    if (fold.from >= cursor || !omitted) omitted++
    cursor = fold.to
    if (cursor >= to) break
  }
  append(to)
  return { source: parts.join(''), omitted }
}

export async function copySelection(view: EditorView, exact: boolean) {
  function report(message: string) {
    view.dispatch({ effects: feedback(message, 'copy'), annotations: Transaction.addToHistory.of(false) })
  }

  const { state } = view
  const { from, to } = state.selection.main
  if (state.selection.ranges.length !== 1) return report('Select a single range to copy.')
  if (from === to) return report('Select text to copy.')
  if (to - from > 2 * 1024 * 1024) return report('Selection too large to copy. Select a smaller range.')
  const first = state.doc.lineAt(from).number
  const last = state.doc.lineAt(to - 1).number
  const lines = first === last ? 'Line ' + first : 'Lines ' + first + '–' + last
  const excerpt = exact ? { source: serialize(state, from, to), omitted: 0 } : visibleSource(state, from, to)
  if (!excerpt) return report(lines + ' · Too many folds. Select a smaller range.')
  const { source, omitted } = excerpt
  if (!source) return report(lines + ' · Selection is entirely folded. Use Copy exact selection including folds.')
  if (/[\uD800-\uDFFF]/u.test(source)) return report(lines + ' · Select complete Unicode characters to copy.')

  report('Copying selection…')
  const pending = view.state.field(commandFeedback)
  let message
  try {
    await navigator.clipboard.writeText(source)
    const count = omitted + (omitted === 1 ? ' fold omitted' : ' folds omitted')
    message = (exact ? 'Copied exact selection' : 'Copied visible selection') + ' · ' + lines + ' · ' + count
  } catch {
    message = lines + ' · Clipboard write failed. Check clipboard access and try again.'
  }
  if (view.dom.isConnected && view.state.field(commandFeedback) === pending) report(message)
}
