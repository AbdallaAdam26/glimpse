import { syntaxTree, syntaxTreeAvailable } from '@codemirror/language'
import { searchPanelOpen } from '@codemirror/search'
import { Decoration, ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view'
import type { EditorState } from '@codemirror/state'
import type { Node, Tree } from './enclosing'
import { functionReferences, maxReferenceLength, verifiedGroup } from './functionReferences'

const mark = Decoration.mark({ class: 'glimpse-reference-highlight' })

function identifier(node: Node) {
  return node.name === 'VariableName' || node.name === 'VariableDefinition' ||
    node.name === 'Identifier' || node.name === 'BoundIdentifier'
}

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
      if (token.from !== main.from || token.to !== main.to || !identifier(token)) return
      const group = this.references(state, token)
      if (group) this.decorations = Decoration.set(group.identifiers.filter(node => node.from !== token.from)
        .map(node => mark.range(node.from, node.to)), true)
    },
    references(state: EditorState, token: Node) {
      const tree = syntaxTree(state)
      if (tree !== indexed) {
        indexed = tree
        lookup = functionReferences(state.doc, tree)
      }
      return lookup && verifiedGroup(lookup, token)
    },
  }
}, { decorations: plugin => plugin.decorations })

export function caretIdentifier(view: EditorView) {
  const { state } = view
  const { main, ranges } = state.selection
  if (view.composing || !main.empty || ranges.length !== 1 || searchPanelOpen(state) ||
      state.doc.length > maxReferenceLength || !syntaxTreeAvailable(state)) return
  const tree = syntaxTree(state)
  const right = tree.resolveInner(main.head, 1)
  const token = identifier(right) ? right : tree.resolveInner(main.head, -1)
  if (!identifier(token) || token.to - token.from > 100) return
  return token
}

export function referenceAtCaret(view: EditorView) {
  const token = caretIdentifier(view)
  return token && view.plugin(referenceHighlights)?.references(view.state, token)
}
