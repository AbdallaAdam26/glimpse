import { rustRegion } from './rustReading'
import { rustTree } from './rustLanguage'
import { foldable, foldEffect, foldedRanges, foldNodeProp, syntaxTree, unfoldEffect } from '@codemirror/language'
import { type EditorState, Transaction } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { pythonRegion, pythonTree } from './pythonStructure'
import { enclosing, type Node } from './enclosing'

type Span = { from: number, to: number }

function region(state: EditorState, head: number): Span | null {
  const line = state.doc.lineAt(head)
  const pos = Math.max(head, line.from + line.text.search(/\S/))
  const tree = syntaxTree(state)
  if (pythonTree(tree)) return pythonRegion(state, head) ?? foldable(state, line.from, line.to)
  let node: Node | null = tree.resolveInner(pos, pos === line.to ? -1 : 1)
  if (rustTree(tree)) return rustRegion(state, node) ?? foldable(state, line.from, line.to)
  for (; node && node.name !== 'Script'; node = node.parent) {
    const fold = node.type.prop(foldNodeProp)
    if (fold && !node.lastChild?.type.isError) {
      const range = fold(node, state)
      if (range) return range
    }
    if (node.from < line.from && node.name.endsWith('Statement')) continue
    if (node.name === 'VariableDeclaration' || node.name === 'ExportDeclaration' || node.name === 'ArrowFunction') {
      const body = enclosing(tree, state.doc, pos)?.body
      if (body && body.from >= node.from && body.to <= node.to) {
        return body.name === 'Block' ? { from: body.from + 1, to: body.to - 1 } : body
      }
    }
    const body = node.getChild('Block') ?? node.getChild('ClassBody') ?? node.getChild('ObjectType')
    if (body && body.from >= pos && !body.lastChild?.type.isError) {
      const range = body.type.prop(foldNodeProp)?.(body, state)
      if (range) return range
    }
    if (node.parent?.name === 'Block') {
      const range = foldable(state, line.from, line.to)
      if (range) return range
    }
  }
  return foldable(state, line.from, line.to)
}

export function toggleBlock(view: EditorView) {
  const { state } = view
  const { head } = state.selection.main
  const folds = foldedRanges(state)
  let hidden: Span | undefined
  folds.between(head, head, (from, to) => {
    if (from <= head && head < to && (!hidden || from < hidden.from)) hidden = { from, to }
  })
  const target = hidden ?? region(state, head)
  if (!target || target.from >= target.to) return
  let open = !!hidden
  folds.between(target.from, target.from, (from, to) => {
    if (from === target.from && to === target.to) open = true
  })
  const anchor = open ? head : Math.min(target.from, head)
  view.dispatch({
    effects: [
      (open ? unfoldEffect : foldEffect).of({ from: target.from, to: target.to }),
      EditorView.scrollIntoView(anchor, { y: 'nearest' }),
      EditorView.announce.of(open ? 'Block expanded' : 'Block folded'),
    ],
    annotations: Transaction.addToHistory.of(false),
  })
}
