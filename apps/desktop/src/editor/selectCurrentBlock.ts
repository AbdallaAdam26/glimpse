import { ensureSyntaxTree, foldedRanges } from '@codemirror/language'
import { EditorSelection, type EditorState, Transaction } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { unfoldIntersecting } from './folds'
import { blockContext } from './blockContext'
import { completeBlock, maxBlockLength } from './completeBlock'
import { contextBindings } from './contextBindings'
import { enclosing } from './enclosing'
import { supportsContext } from './languages'
import { pythonAt, pythonContext, pythonNavigation } from './pythonContext'
import { pythonTree } from './pythonStructure'
import { rustAt, rustContext } from './rustContext'
import { rustTree } from './rustLanguage'
import { prepareSelection } from './textTarget'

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

function blockRange(state: EditorState, path: string) {
  const block = currentBlock(state, path)
  const ranges = block?.sourceRanges?.filter(range => range.kind === 'block')
  if (!ranges || ranges.length !== 1) return
  const { from, to } = ranges[0]
  const { doc, selection } = state
  const { main } = selection
  if (from < 0 || from >= to || to > doc.length || main.to > to) return
  if (main.from < from && (!main.empty || doc.lineAt(main.from).to < from || doc.sliceString(main.from, from).trim())) return
  const source = doc.sliceString(from, to)
  if (/[\0\uD800-\uDFFF]/u.test(source)) return
  return { from, to, source, partial: block?.partial || block?.rangesPartial }
}

function hiddenBlock(state: EditorState, path: string) {
  const folds = foldedRanges(state)
  if (!folds.size) return
  const range = blockRange(state, path)
  if (!range || range.partial) return
  let hidden = false
  folds.between(range.from, range.to, (from, to) => {
    if (from < range.to && to > range.from) {
      hidden = true
      return false
    }
  })
  if (hidden) return range
}

export function canRevealCurrentBlock(state: EditorState, path: string): boolean {
  return !!hiddenBlock(state, path)
}

export function revealCurrentBlock(state: EditorState, path: string) {
  const range = hiddenBlock(state, path)
  if (!range) return
  return (view: EditorView) => {
    if (view.compositionStarted || view.state.doc !== state.doc || !view.state.selection.eq(state.selection)) return
    const effects = unfoldIntersecting(view.state, [range])
    if (!effects.length) return
    view.dispatch({
      effects: [...effects, EditorView.scrollIntoView(state.selection.main.head, { y: 'nearest' })],
      annotations: Transaction.addToHistory.of(false),
    })
  }
}

export function selectCurrentBlock(state: EditorState, path: string) {
  const range = blockRange(state, path)
  if (range) return prepareSelection(state, EditorSelection.single(range.from, range.to))
}

export function selectBlockMatches(state: EditorState, path: string) {
  const { main, ranges } = state.selection
  if (ranges.length !== 1 || main.empty || main.to > state.doc.lineAt(main.from).to) return
  const block = blockRange(state, path)
  if (!block) return
  const query = state.doc.sliceString(main.from, main.to)
  if (/[\uD800-\uDFFF]/u.test(query)) return
  const matches = []
  let primary = -1
  for (let at = block.source.indexOf(query); at !== -1; at = block.source.indexOf(query, at + 1)) {
    const from = block.from + at
    if (matches.length === 100 || from < (matches.at(-1)?.to ?? 0)) return
    if (from === main.from) primary = matches.length
    matches.push(from === main.from ? main : EditorSelection.range(from, from + query.length))
  }
  if (matches.length < 2 || primary < 0) return
  return prepareSelection(state, EditorSelection.create(matches, primary))
}
