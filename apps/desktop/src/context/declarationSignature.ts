import { syntaxTree } from '@codemirror/language'
import type { BlockContext } from '../editor/blockContext'
import { matchesSnapshot } from '../editor/contextSnapshot'
import { enclosing } from '../editor/enclosing'
import { pythonAt } from '../editor/pythonContext'
import { bodyRange, pythonTree } from '../editor/pythonStructure'
import { rustAt } from '../editor/rustContext'
import { rustTree } from '../editor/rustLanguage'
import { primaryView } from '../navigation/useBlockCommandCheck'

export function declarationSignature(root: HTMLElement | null, path: string, block: BlockContext) {
  if (!block.partial) return block.signature
  const state = primaryView(root)?.state
  if (!state || !matchesSnapshot(block, path, state.doc, true)) return
  const tree = syntaxTree(state)
  const { doc, selection } = state
  const head = selection.main.head
  const read = (from: number, to: number) => {
    if (doc.lineAt(from).number !== block.line) return
    const signature = doc.sliceString(from, to).trim()
    if (signature.startsWith(block.signature)) return signature
  }
  if (pythonTree(tree)) {
    const fn = pythonAt(tree, doc, head)
    const body = fn?.getChild('Body')
    const range = body && bodyRange(doc, body)
    if (fn && range) return read(fn.from, range.from)
  } else if (rustTree(tree)) {
    const fn = rustAt(tree, doc, head)
    const body = fn?.getChild('Block')
    if (fn && body) return read(fn.from, body.from)
  } else {
    const owner = enclosing(tree, doc, head)
    if (owner) return read(owner.start, owner.body.from)
  }
}
