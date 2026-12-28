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
    if (rustTree(tree)) rustReading(state.doc, tree, level, fold, limit)
    else if (pythonTree(tree)) pythonReading(state.doc, tree, level, fold, limit)
    else tree.iterate({
      enter(ref) {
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
  return state.update({ effects, annotations: Transaction.addToHistory.of(false) })
}

export function changeLevel(view: EditorView, level: Level, limit: PreviewLines, keepCaret = false) {
  const selection = view.state.selection.main
  const { head } = selection
  const coords = view.coordsAtPos(view.lineBlockAt(head).from)
  const row = coords ? coords.top - view.scrollDOM.getBoundingClientRect().top : -1
  const reveal = selection.empty ? head : selection
  const transaction = readingLevel(view.state, level, keepCaret ? reveal : undefined, limit)
  let scroll: StateEffect<unknown> = view.scrollSnapshot()
  if (row >= 0 && row < view.scrollDOM.clientHeight) {
    let anchor = head
    foldedRanges(transaction.state).between(head, head, from => { anchor = Math.min(anchor, from) })
    scroll = EditorView.scrollIntoView(view.state.doc.lineAt(anchor).from, { y: 'start', yMargin: row })
  }
  view.dispatch([transaction, transaction.state.update({ effects: scroll })])
}

export function finishReading(view: EditorView, level: Level, limit: PreviewLines, keepCaret = false) {
  const start = view.state
  if (level === 1 || level === 4 || syntaxTree(start).length === start.doc.length) return

  function resume() {
    const state = view.state
    if (state.doc !== start.doc || !state.selection.eq(start.selection) ||
        foldedRanges(state) !== foldedRanges(start)) return
    if (ensureSyntaxTree(state, state.doc.length, 8)) changeLevel(view, level, limit, keepCaret)
    else pending = setTimeout(resume, 16)
  }

  let pending = setTimeout(resume, 16)
  return () => clearTimeout(pending)
}
