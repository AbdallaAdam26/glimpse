import { foldedRanges, syntaxTree, syntaxTreeAvailable } from '@codemirror/language'
import { RangeSetBuilder } from '@codemirror/state'
import { Decoration, ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view'
import { pythonTree } from './pythonStructure'
import { rustTree } from './rustLanguage'
import { completeBlock } from './completeBlock'
import type { Node } from './enclosing'

const parameter = Decoration.mark({ class: 'glimpse-parameter' })
const namedClass = Decoration.mark({ class: 'glimpse-class' })
const punctuation = Decoration.mark({ class: 'glimpse-punctuation' })

function parameterList(node: Node, python: boolean) {
  const parent = node.parent
  if (node.name === 'BoundIdentifier' && parent?.name === 'Parameter') {
    const list = parent.parent
    if (list?.name === 'ParamList' && ['FunctionItem', 'ClosureExpression'].includes(list.parent?.name ?? '')) return list
  }
  if (parent?.name !== 'ParamList') return
  if (node.name === 'VariableDefinition') return parent
  if (!python || node.name !== 'VariableName') return
  const before = node.prevSibling
  if (!before || ['(', ',', '*', '**'].includes(before.name)) return parent
}

function declarations(view: EditorView) {
  const { state, visibleRanges } = view
  if (visibleRanges.length > 512) return Decoration.none
  const tree = syntaxTree(state)
  const builder = new RangeSetBuilder<Decoration>()
  const checked = new Map<number, boolean>()
  const python = pythonTree(tree)
  const extraColon = python || rustTree(tree)
  let remaining = 32768
  let budget = 32768
  for (const { from, to } of visibleRanges) {
    remaining -= to - from
    if (remaining < 0) return Decoration.none
    if (!syntaxTreeAvailable(state, to)) continue
    tree.iterate({ from, to, enter(ref) {
      if (ref.from < from || ref.to > to || ref.to === ref.from) return
      if (ref.name === '.' || ref.name === ':' && extraColon) {
        builder.add(ref.from, ref.to, punctuation)
        return
      }
      if (ref.name !== 'VariableDefinition' && ref.name !== 'VariableName' && ref.name !== 'BoundIdentifier') return
      const node = ref.node
      if (node.name === 'VariableDefinition' && node.parent?.name === 'ClassExpression' &&
          node.parent.getChild('ClassBody')?.lastChild?.name === '}') {
        builder.add(ref.from, ref.to, namedClass)
        return
      }
      const list = parameterList(node, python)
      if (!list) return
      if (!checked.has(list.from)) {
        const size = list.to - list.from
        budget -= size
        checked.set(list.from, budget >= 0 && size <= 4096 && completeBlock(list))
      }
      if (checked.get(list.from)) builder.add(ref.from, ref.to, parameter)
    } })
  }
  return builder.finish()
}

export const declarationTokens = ViewPlugin.define(view => ({
  decorations: declarations(view),
  update({ state, startState, docChanged, viewportChanged }: ViewUpdate) {
    if (docChanged || viewportChanged || syntaxTree(state) !== syntaxTree(startState) ||
        foldedRanges(state) !== foldedRanges(startState)) this.decorations = declarations(view)
  },
}), { decorations: plugin => plugin.decorations })
