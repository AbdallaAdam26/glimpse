import { ensureSyntaxTree, syntaxTreeAvailable } from '@codemirror/language'
import { StateEffect, StateField, Transaction, type EditorState } from '@codemirror/state'
import { EditorView, showPanel } from '@codemirror/view'
import type { Tree } from './enclosing'
import { revealPosition } from './navigation'

const report = StateEffect.define<string>()
const positions = new WeakMap<Tree, number[]>()

export const syntaxFeedback = StateField.define<string>({
  create: () => '',
  update(message, tr) {
    if (tr.docChanged) return ''
    for (const effect of tr.effects) if (effect.is(report)) return effect.value
    return tr.selection ? '' : message
  },
  provide: field => showPanel.from(field, message => message ? () => {
    const dom = document.createElement('div')
    dom.className = 'glimpse-syntax-status'
    dom.setAttribute('role', 'status')
    dom.textContent = message
    return { dom }
  } : null),
})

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

function feedback(message: string) {
  return [report.of(message), EditorView.announce.of(message)]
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
  revealPosition(view, target, feedback(message))
}
