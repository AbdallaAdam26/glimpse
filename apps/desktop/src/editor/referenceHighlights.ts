import { syntaxTree, syntaxTreeAvailable } from '@codemirror/language'
import { searchPanelOpen } from '@codemirror/search'
import { Decoration, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import type { Tree } from './enclosing'
import { functionReferences, maxReferenceLength, relatedIdentifiers } from './functionReferences'

const mark = Decoration.mark({ class: 'glimpse-reference-highlight' })

export const referenceHighlights = ViewPlugin.define(() => {
  let indexed: Tree | undefined
  let lookup: ReturnType<typeof functionReferences>
  let pending = false
  return {
    decorations: Decoration.none,
    update({ docChanged, selectionSet, state, transactions, view }: ViewUpdate) {
      if (docChanged) {
        indexed = lookup = undefined
        pending = false
        this.decorations = Decoration.none
        return
      }
      if (!selectionSet && !pending && !this.decorations.size) return
      if (searchPanelOpen(state) || view.composing) {
        pending = false
        this.decorations = Decoration.none
        return
      }
      if (!pending && !selectionSet) return
      this.decorations = Decoration.none
      const { main, ranges } = state.selection
      pending = false
      if (ranges.length !== 1 || main.empty || main.to - main.from > 100 || state.doc.length > maxReferenceLength ||
          transactions.some(tr => tr.isUserEvent('select.search'))) return
      const tree = syntaxTree(state)
      if (tree.length !== state.doc.length || !syntaxTreeAvailable(state)) {
        pending = true
        return
      }
      const token = tree.resolveInner(main.from, 1)
      if (token.from !== main.from || token.to !== main.to ||
          token.name !== 'VariableDefinition' && token.name !== 'VariableName') return
      if (tree !== indexed) {
        indexed = tree
        lookup = functionReferences(state.doc, tree)
      }
      if (lookup) this.decorations = Decoration.set(relatedIdentifiers(lookup, token).map(
        node => mark.range(node.from, node.to)), true)
    },
  }
}, { decorations: plugin => plugin.decorations })
