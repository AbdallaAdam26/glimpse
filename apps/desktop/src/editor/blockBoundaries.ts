import { syntaxTree, syntaxTreeAvailable } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import { completeBlock } from './completeBlock'
import { describe, isFunction, type Tree } from './enclosing'
import { pythonTree, visitPython } from './pythonStructure'
import { rustTree } from './rustLanguage'
import { visitRust } from './rustStructure'

export type Boundary = { from: number, to: number }

const maxFunctions = 512
const cache = new WeakMap<Tree, Boundary[]>()

function collect(state: EditorState, tree: Tree) {
  if (!completeBlock(tree.topNode)) return []
  const blocks: Boundary[] = []
  const { doc } = state
  let count = 0
  function add(start: number, end: number) {
    if (++count > maxFunctions || end <= start) return
    const from = doc.lineAt(start).from
    const to = doc.lineAt(end - 1).to
    if (blocks.at(-1)?.from !== from) blocks.push({ from, to })
  }

  if (pythonTree(tree)) {
    visitPython(doc, tree, (_, kind, from, to) => {
      if (kind !== 'class') add(from, to)
    }, true)
  } else if (rustTree(tree)) {
    visitRust(doc, tree, (_, _kind, from, to, item) => {
      if (item.name !== 'FunctionItem' || !item.getChild('Block')) return
      add(item.parent?.name === 'AttributeItem' ? item.parent.from : from, to)
    })
  } else {
    tree.iterate({
      enter(ref) {
        if (count > maxFunctions) return false
        if (!ref.name.includes('Function') && ref.name !== 'MethodDeclaration' && ref.name !== 'Property') return
        const node = ref.node
        if (!isFunction(node)) return
        const block = describe(node)
        if (block?.name) add(block.start, block.end)
      },
    })
  }
  return count > maxFunctions ? [] : blocks
}

export function blockBoundaries(state: EditorState) {
  const tree = syntaxTree(state)
  if (tree.length !== state.doc.length || !syntaxTreeAvailable(state)) return []
  let blocks = cache.get(tree)
  if (!blocks) {
    blocks = collect(state, tree)
    cache.set(tree, blocks)
  }
  return blocks
}
