import { ensureSyntaxTree, syntaxTreeAvailable } from '@codemirror/language'
import { Transaction, type EditorState } from '@codemirror/state'
import { callerExcerptRange } from './callerSites'
import { feedback } from './commandFeedback'
import type { EditorView } from '@codemirror/view'
import type { Tree } from './enclosing'
import { revealPosition } from './navigation'

export type SyntaxIssue = { line: number, column: number, offset: number, excerpt: string, point: number }

const positions = new WeakMap<Tree, number[]>()

function issues(state: EditorState) {
  const { length } = state.doc
  if (!length) return []
  if (length > 256_000) return
  const tree = ensureSyntaxTree(state, length, 20)
  if (!tree || tree.length !== length || !syntaxTreeAvailable(state)) return
  const cached = positions.get(tree)
  if (cached) return cached
  const found: number[] = []
  const cursor = tree.cursor()
  let count = 0
  do {
    if (++count > 100_000) return
    if (!cursor.type.isError || found.at(-1) === cursor.from) continue
    if (found.length >= 512) return
    found.push(cursor.from)
  } while (cursor.next())
  positions.set(tree, found)
  return found
}

export function syntaxIssues(state: EditorState, supported: boolean): SyntaxIssue[] | null {
  const found = supported ? issues(state) : undefined
  if (!found) return null
  let line = 0
  let text = ''
  return found.map(offset => {
    const row = state.doc.lineAt(offset)
    if (row.number !== line) {
      line = row.number
      text = row.text
    }
    const column = offset - row.from + 1
    const range = callerExcerptRange(text, column - 1)
    const safe = range.excerpt.replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, match => ' '.repeat(match.length))
    const excerpt = safe.trim()
    const start = range.from - range.prefix + safe.length - safe.trimStart().length
    const point = Math.min(excerpt.length, Math.max(0, column - 1 - start))
    return { line, column, offset, excerpt, point }
  })
}

function neighbor(found: number[], head: number, forward: boolean) {
  if (forward) {
    const next = found.findIndex(pos => pos > head)
    return next < 0 ? 0 : next
  }
  const current = found.findIndex(pos => pos >= head)
  return current <= 0 ? found.length - 1 : current - 1
}

export function jumpToIssue(view: EditorView, supported: boolean, forward: boolean) {
  const { state } = view
  const found = supported ? issues(state) : undefined
  if (!found?.length) {
    const message = !supported ? 'Parser issues unavailable for this file type.'
      : !found ? 'Parser check incomplete.' : 'No parser issues found.'
    view.dispatch({ effects: feedback(message), annotations: Transaction.addToHistory.of(false) })
    return
  }
  const index = neighbor(found, state.selection.main.head, forward)
  const target = found[index]
  const line = state.doc.lineAt(target)
  const message = `Parser issue ${index + 1} of ${found.length} · Line ${line.number}, column ${target - line.from + 1}`
  revealPosition(view, target, feedback(message), Math.max(line.from, target - 12))
}
