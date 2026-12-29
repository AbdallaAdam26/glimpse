import { cancelReading, protectVisible, readingBoundary, readingProgress } from './readingProgress'
import { rustTree } from './rustLanguage'
import { rustReading } from './rustReading'
import { ensureSyntaxTree, foldedRanges, foldEffect, syntaxTree, unfoldEffect } from '@codemirror/language'
import { type EditorState, type SelectionRange, type StateEffect, Transaction } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { pythonTree } from './pythonStructure'
import { pythonReading } from './pythonReading'
import { previewGaps, type PreviewLines } from './preview'

export type Level = 1 | 2 | 3 | 4
const functions = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunction', 'MethodDeclaration', 'Property'])

function collect(state: EditorState, tree: ReturnType<typeof syntaxTree>, level: 2 | 3,
  limit: PreviewLines, fold: (from: number, to: number) => void, parsed = 0) {
  if (rustTree(tree)) rustReading(state.doc, tree, level, fold, limit, parsed)
  else if (pythonTree(tree)) pythonReading(state.doc, tree, level, fold, limit, parsed)
  else tree.iterate({
    from: parsed,
    enter(ref) {
      if (ref.to <= parsed) return false
      if (ref.name === 'BlockComment' || ref.name === 'LineComment') {
        const marker = state.sliceDoc(ref.from, ref.from + 3)
        if (marker === '///' || (marker === '/**' && state.sliceDoc(ref.to - 2, ref.to) === '*/')) {
          fold(ref.from, ref.to)
        }
        return
      }
      if (ref.name !== 'ArrowFunction' && ref.name !== 'Block') return
      const body = ref.name === 'Block' ? ref.node : ref.node.getChild('Expression', 'Arrow')
      if (!body) return
      const block = body.name === 'Block'
      if (block && (!functions.has(body.parent?.name ?? '') || body.lastChild?.name !== '}')) return
      if (level === 2) {
        const inset = block ? 1 : 0
        fold(body.from + inset, body.to - inset)
        return false
      }
      const gaps = previewGaps(state.doc, body, limit)
      if (gaps.length) {
        for (const gap of gaps) fold(gap.from, gap.to)
        return false
      }
    },
  })
}

export function readingLevel(state: EditorState, level: Level, reveal?: number | SelectionRange, limit: PreviewLines = 3) {
  const effects: StateEffect<unknown>[] = []
  const fold = (from: number, to: number) => {
    if (typeof reveal === 'number' && from <= reveal && reveal <= to) return
    if (typeof reveal === 'object' && from < reveal.to && to > reveal.from) return
    if (from < to) effects.push(foldEffect.of({ from, to }))
  }
  for (const iter = foldedRanges(state).iter(); iter.value; iter.next()) {
    effects.push(unfoldEffect.of({ from: iter.from, to: iter.to }))
  }
  if (level === 2 || level === 3) {
    const tree = ensureSyntaxTree(state, state.doc.length, 12) ?? syntaxTree(state)
    effects.push(readingBoundary.of(tree.length < state.doc.length ? tree.length : null))
    collect(state, tree, level, limit, fold)
  } else {
    effects.push(readingBoundary.of(null))
  }
  return state.update({ effects, annotations: Transaction.addToHistory.of(false) })
}

export function changeLevel(view: EditorView, level: Level, limit: PreviewLines, keepCaret = false) {
  const selection = view.state.selection.main
  const reveal = selection.empty ? selection.head : selection
  applyFolds(view, readingLevel(view.state, level, keepCaret ? reveal : undefined, limit))
}

function detachFoldSelection(view: EditorView) {
  if (!view.state.readOnly || view.hasFocus) return
  const dom = view.contentDOM
  const selection = dom.ownerDocument.getSelection()
  if (!selection || selection.rangeCount !== 1) return
  const { anchorNode, focusNode } = selection
  if (!anchorNode || !focusNode || !dom.contains(anchorNode) || !dom.contains(focusNode)) return
  const { anchor, head } = view.state.selection.main
  if (view.posAtDOM(anchorNode, selection.anchorOffset) !== anchor ||
      view.posAtDOM(focusNode, selection.focusOffset) !== head) return
  selection.removeAllRanges()
  return () => {
    if (selection.rangeCount || view.hasFocus) return
    const start = view.domAtPos(anchor)
    const end = view.domAtPos(head)
    if (view.posAtDOM(start.node, start.offset) === anchor && view.posAtDOM(end.node, end.offset) === head) {
      selection.setBaseAndExtent(start.node, start.offset, end.node, end.offset)
    }
  }
}

function applyFolds(view: EditorView, transaction: Transaction) {
  const { head } = view.state.selection.main
  const coords = view.coordsAtPos(view.lineBlockAt(head).from)
  const row = coords ? coords.top - view.scrollDOM.getBoundingClientRect().top : -1
  let scroll: StateEffect<unknown> = view.scrollSnapshot()
  if (row >= 0 && row < view.scrollDOM.clientHeight) {
    let anchor = head
    foldedRanges(transaction.state).between(head, head, from => { anchor = Math.min(anchor, from) })
    scroll = EditorView.scrollIntoView(view.state.doc.lineAt(anchor).from, { y: 'start', yMargin: row })
  }
  const restore = foldedRanges(view.state) !== foldedRanges(transaction.state) ? detachFoldSelection(view) : undefined
  view.dispatch([transaction, transaction.state.update({ effects: scroll })])
  restore?.()
}

export function finishReading(view: EditorView, level: Level, limit: PreviewLines) {
  if (level === 1 || level === 4) return cancelReading(view)
  if (!view.state.field(readingProgress, false)) return

  const resume = () => {
    const state = view.state
    const progress = state.field(readingProgress, false)
    if (!progress) return
    const tree = ensureSyntaxTree(state, state.doc.length, 8)
    if (!tree) {
      pending = setTimeout(resume, 16)
      return
    }
    const protectedRange = protectVisible(state, progress)
    const effects: StateEffect<unknown>[] = [readingBoundary.of(null)]
    collect(state, tree, level, limit, (from, to) => {
      if (from < to && !protectedRange(from, to)) effects.push(foldEffect.of({ from, to }))
    }, progress.parsed)
    applyFolds(view, state.update({ effects, annotations: Transaction.addToHistory.of(false) }))
  }

  let pending = setTimeout(resume, 16)
  return () => clearTimeout(pending)
}
