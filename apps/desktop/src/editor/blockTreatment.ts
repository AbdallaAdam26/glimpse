import { foldedRanges, syntaxTree } from '@codemirror/language'
import { Compartment, countColumn, RangeSetBuilder, Transaction, type Extension } from '@codemirror/state'
import { Decoration, ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view'
import { blockBoundaries, type Boundary } from './blockBoundaries'
import { maxBlockLength } from './completeBlock'
import './blockTreatment.css'

export type BlockTreatment = 'minimal' | 'document' | 'bordered' | 'guides'

function guides(view: EditorView) {
  const { doc, tabSize } = view.state
  const builder = new RangeSetBuilder<Decoration>()
  let unit: number | undefined
  for (let i = 1; i <= Math.min(doc.lines, 80); i++) {
    const line = doc.line(i)
    const spaces = /^ {1,8}(?=\S)/.exec(doc.sliceString(line.from, Math.min(line.to, line.from + 9)))
    if (spaces) unit = Math.min(unit ?? 8, spaces[0].length)
  }
  for (const { from } of view.viewportLineBlocks) {
    const row = doc.lineAt(from)
    const indent = /^[ \t]+/.exec(doc.sliceString(from, Math.min(row.to, from + 80)))?.[0]
    if (!indent) continue
    const step = indent.startsWith('\t') ? tabSize : unit ?? tabSize
    const width = Math.min(countColumn(indent, tabSize), step * 16)
    builder.add(from, from, Decoration.line({ class: 'glimpse-guides',
      attributes: { style: '--guide-width:' + width + 'ch;--guide-step:' + step + 'ch' } }))
  }
  return builder.finish()
}

function boundaries(view: EditorView, bordered: boolean) {
  const blocks = blockBoundaries(view.state)
  if (!blocks.length) return Decoration.none
  const { head } = view.state.selection.main
  let selected: Boundary | undefined
  for (const block of blocks) {
    if (block.from > head) break
    if (head <= block.to) selected = block
  }
  const builder = new RangeSetBuilder<Decoration>()
  let open: Boundary[] = []
  let index = 0
  for (const { from, to } of view.viewportLineBlocks) {
    open = open.filter(block => block.to >= from)
    while (index < blocks.length && blocks[index].from <= from) {
      const block = blocks[index++]
      if (block.to >= from) open.push(block)
    }
    const inner = open.at(-1)
    if (!inner || !bordered && inner.from !== from) continue
    const classes = [bordered ? 'glimpse-bordered' : 'glimpse-minimal']
    if (inner.from === from) classes.push('glimpse-block-start')
    if (inner.to <= to) classes.push('glimpse-block-end')
    if (inner === selected && inner.from === from) classes.push('glimpse-block-current')
    if (open.length > 1) classes.push('glimpse-block-nested')
    builder.add(from, from, Decoration.line({ class: classes.join(' ') }))
  }
  return builder.finish()
}

function treatment(mode: Exclude<BlockTreatment, 'document'>) {
  function draw(view: EditorView) {
    if (view.state.doc.length > maxBlockLength || view.viewportLineBlocks.length > 1024) return Decoration.none
    return mode === 'guides' ? guides(view) : boundaries(view, mode === 'bordered')
  }
  return ViewPlugin.define(view => ({
    decorations: draw(view),
    update({ state, startState, docChanged, selectionSet, viewportChanged }: ViewUpdate) {
      if (docChanged || viewportChanged || foldedRanges(state) !== foldedRanges(startState) ||
          (mode === 'guides' ? state.tabSize !== startState.tabSize :
            selectionSet || syntaxTree(state) !== syntaxTree(startState))) this.decorations = draw(view)
    },
  }), { decorations: plugin => plugin.decorations })
}

const slot = new Compartment()
const modes: Record<BlockTreatment, Extension> = {
  document: [], minimal: treatment('minimal'), bordered: treatment('bordered'), guides: treatment('guides'),
}

export function blockExtension(mode: BlockTreatment = 'minimal') {
  return slot.of(modes[mode])
}

export function updateTreatment(view: EditorView, mode: BlockTreatment = 'minimal') {
  if (slot.get(view.state) !== modes[mode]) view.dispatch({
    effects: slot.reconfigure(modes[mode]),
    annotations: Transaction.addToHistory.of(false),
  })
}
