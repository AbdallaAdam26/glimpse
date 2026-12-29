import { ensureSyntaxTree } from '@codemirror/language'
import { EditorSelection, type EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { blockContext } from './blockContext'
import { completeBlock, maxBlockLength } from './completeBlock'
import { contextBindings } from './contextBindings'
import { enclosing } from './enclosing'
import { supportsContext } from './languages'
import { recordJump } from './locationHistory'
import { pythonAt, pythonContext, pythonNavigation } from './pythonContext'
import { pythonTree } from './pythonStructure'
import { rustAt, rustContext } from './rustContext'
import { rustTree } from './rustLanguage'
import { selectTarget } from './textTarget'

function currentBlock(state: EditorState, path: string) {
  const { doc, selection } = state
  if (!supportsContext(path) || selection.ranges.length !== 1 || doc.length > maxBlockLength) return
  const tree = ensureSyntaxTree(state, doc.length, 12)
  if (!tree || tree.length !== doc.length || !completeBlock(tree.topNode)) return
  const { head } = selection.main
  if (rustTree(tree)) {
    const fn = rustAt(tree, doc, head)
    return fn && rustContext(doc, fn, 0, tree)
  }
  if (pythonTree(tree)) {
    const fn = pythonAt(tree, doc, head)
    const stub = /\.pyi$/i.test(path)
    return fn && pythonContext(doc, fn, 0, tree, stub, stub ? undefined : pythonNavigation(doc, tree, path))
  }
  const block = enclosing(tree, doc, head)
  return block && blockContext(doc, block, contextBindings(doc, tree), 0)
}

export function selectCurrentBlock(state: EditorState, path: string) {
  const block = currentBlock(state, path)
  const ranges = block?.sourceRanges?.filter(range => range.kind === 'block')
  if (!ranges || ranges.length !== 1) return
  const { from, to } = ranges[0]
  const { doc, selection } = state
  const { main } = selection
  if (from < 0 || from >= to || to > doc.length || main.to > to) return
  if (main.from < from && (!main.empty || doc.lineAt(main.from).to < from || doc.sliceString(main.from, from).trim())) return
  if (/[\0\uD800-\uDFFF]/u.test(doc.sliceString(from, to))) return
  const target = EditorSelection.single(from, to)
  return (view: EditorView) => {
    if (view.composing || view.state.doc !== doc || !selection.eq(view.state.selection)) return
    selectTarget(view, target, recordJump(view, target))
  }
}
