import { syntaxTree, syntaxTreeAvailable } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import { maxBlockLength } from './completeBlock'
import { enclosing, type Tree } from './enclosing'
import { pythonAt } from './pythonContext'
import { bodyRange, pythonTree } from './pythonStructure'
import { rustAt } from './rustContext'
import { rustTree } from './rustLanguage'
import { validRustFunction } from './rustNoteSymbols'

const valid = new WeakMap<Tree, boolean>()

function reliable(tree: Tree) {
  const cached = valid.get(tree)
  if (cached !== undefined) return cached
  const cursor = tree.cursor()
  let count = 0
  do {
    if (cursor.type.isError || ++count > 25_000) {
      valid.set(tree, false)
      return false
    }
  } while (cursor.next())
  valid.set(tree, true)
  return true
}

export function focusRange(state: EditorState) {
  const { doc, selection } = state
  if (selection.ranges.length !== 1 || !selection.main.empty) return
  const tree = syntaxTree(state)
  if (tree.length !== doc.length || !syntaxTreeAvailable(state) || !reliable(tree)) return
  const { head } = selection.main
  const line = doc.lineAt(head)
  if (line.length > 8192) return
  let start, end
  if (rustTree(tree)) {
    const fn = rustAt(tree, doc, head)
    if (!fn) return
    start = fn.parent?.name === 'AttributeItem' ? fn.parent.from : fn.from
    end = fn.to
    if (end - start > maxBlockLength || !validRustFunction(doc, fn)) return
    const body = fn.getChild('Block')
    if (body?.firstChild?.name !== '{' || body.lastChild?.name !== '}') return
  } else if (pythonTree(tree)) {
    const fn = pythonAt(tree, doc, head)
    const body = fn?.getChild('Body')
    const range = body && bodyRange(doc, body)
    if (!fn || !range) return
    start = fn.parent?.name === 'DecoratedStatement' ? fn.parent.from : fn.from
    end = range.to
  } else {
    const block = enclosing(tree, doc, head)
    if (!block) return
    start = block.start
    end = block.end
  }
  if (end <= start || line.to < start || line.from >= end) return
  return { from: doc.lineAt(start).from, to: doc.lineAt(end - 1).to }
}
