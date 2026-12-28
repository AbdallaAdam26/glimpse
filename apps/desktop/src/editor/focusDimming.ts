import { foldedRanges, syntaxTree } from '@codemirror/language'
import { searchPanelOpen } from '@codemirror/search'
import { Compartment, RangeSetBuilder, Transaction, type Extension } from '@codemirror/state'
import { Decoration, ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view'
import { focusRange } from './focusRange'

export type FocusDimming = 'off' | 'subtle' | 'medium'

function outside(view: EditorView, mark: Decoration) {
  const { state, visibleRanges } = view
  if (searchPanelOpen(state) || visibleRanges.length > 512) return Decoration.none
  const active = focusRange(state)
  if (!active) return Decoration.none
  const builder = new RangeSetBuilder<Decoration>()
  let previous = -1
  let count = 0
  for (const { from, to } of visibleRanges) {
    let line = state.doc.lineAt(from)
    for (;;) {
      if (++count > 1024) return Decoration.none
      if (line.from > previous && (line.from < active.from || line.from > active.to)) {
        builder.add(line.from, line.from, mark)
      }
      previous = line.from
      if (line.to >= to) break
      line = state.doc.lineAt(line.to + 1)
    }
  }
  return builder.finish()
}

function dimming(level: 'subtle' | 'medium') {
  const mark = Decoration.line({ class: 'glimpse-dim-' + level })
  return ViewPlugin.define(view => ({
    decorations: outside(view, mark),
    update({ state, startState, docChanged, selectionSet, viewportChanged }: ViewUpdate) {
      if (docChanged || selectionSet || viewportChanged || syntaxTree(state) !== syntaxTree(startState) ||
          searchPanelOpen(state) !== searchPanelOpen(startState) || foldedRanges(state) !== foldedRanges(startState)) {
        this.decorations = outside(view, mark)
      }
    },
  }), { decorations: plugin => plugin.decorations })
}

const slot = new Compartment()
const levels: Record<FocusDimming, Extension> = { off: [], subtle: dimming('subtle'), medium: dimming('medium') }

export function focusExtension(level: FocusDimming = 'off') {
  return slot.of(levels[level])
}

export function updateFocus(view: EditorView, level: FocusDimming = 'off') {
  if (slot.get(view.state) !== levels[level]) view.dispatch({
    effects: slot.reconfigure(levels[level]),
    annotations: Transaction.addToHistory.of(false),
  })
}
