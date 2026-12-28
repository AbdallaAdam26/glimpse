import { foldedRanges, foldNodeProp, languageDataProp, syntaxTree } from '@codemirror/language'
import { pythonLanguage } from '@codemirror/lang-python'
import type { EditorState, Text } from '@codemirror/state'
import type { Node, Tree } from './enclosing'

export function pythonTree(tree: Tree) {
  return tree.type.prop(languageDataProp) === pythonLanguage.data
}

const errors = new WeakMap<Tree, { invalid: Set<number>, malformed: boolean }>()

export function pythonErrors(tree: Tree) {
  const cached = errors.get(tree)
  if (cached) return cached
  const invalid = new Set<number>()
  const result = { invalid, malformed: false }
  tree.iterate({
    enter(ref) {
      if (!ref.type.isError) return
      result.malformed = true
      for (let node = ref.node.parent; node; node = node.parent) {
        if (invalid.has(node.from)) break
        if (node.name === 'Body' || node.name === 'DecoratedStatement' ||
            node.name === 'FunctionDefinition' || node.name === 'ClassDefinition') invalid.add(node.from)
      }
    },
  })
  errors.set(tree, result)
  return result
}

export function bodyRange(doc: Text, body: Node) {
  const colon = body.firstChild
  if (colon?.name !== ':' || !colon.nextSibling) return null
  const to = body.to - Number(doc.lineAt(body.to).from === body.to)
  return to > colon.to ? { from: colon.to, to } : null
}

function foldBody(body: Node, state: EditorState) {
  const tree = syntaxTree(state)
  if (tree.length !== state.doc.length) return null
  const { invalid } = pythonErrors(tree)
  const owner = body.parent
  if (invalid.has(body.from) || (owner && invalid.has(owner.from)) ||
      (owner?.parent?.name === 'DecoratedStatement' && invalid.has(owner.parent.from))) return null
  return bodyRange(state.doc, body)
}

export const pythonReader = pythonLanguage.configure({
  props: [foldNodeProp.add({ Body: foldBody })],
})

export function docstring(body: Node) {
  let first = body.firstChild?.nextSibling
  while (first?.name === 'Comment') first = first.nextSibling
  if (first?.name !== 'ExpressionStatement') return
  const value = first.firstChild
  if (value?.name === 'String' && !value.nextSibling) return value
}

export function pythonRegion(state: EditorState, head: number) {
  const line = state.doc.lineAt(head)
  const pos = Math.max(head, line.from + line.text.search(/\S/))
  let node: Node | null = syntaxTree(state).resolveInner(pos, pos === line.to ? -1 : 1)
  for (; node; node = node.parent) {
    const owner = node.name === 'DecoratedStatement'
      ? node.getChild('FunctionDefinition') ?? node.getChild('ClassDefinition') : node
    const body = owner?.name === 'Body' ? owner : owner?.getChild('Body')
    if (!body) continue
    const range = foldBody(body, state)
    const literal = docstring(body)
    if (range && literal) {
      foldedRanges(state).between(literal.to, literal.to, (from, to) => {
        if (to === range.to && (from === literal.to || from === range.from)) {
          range.from = from
          return false
        }
      })
    }
    return range
  }
  return null
}

export function visitPython(doc: Text, tree: Tree, visit: (
  name: Node, kind: string, from: number, to: number, body: Node,
) => void, includeDecorators = false) {
  if (tree.length !== doc.length) return
  const { invalid } = pythonErrors(tree)
  tree.iterate({
    enter(ref) {
      if (ref.name !== 'ClassDefinition' && ref.name !== 'FunctionDefinition') return
      const node = ref.node
      const parent = node.parent
      const decorated = parent?.name === 'DecoratedStatement'
      if (invalid.has(node.from) || (decorated && invalid.has(parent.from))) return false
      const name = node.getChild('VariableName')
      const body = node.getChild('Body')
      if (!name || !body || name.to <= name.from) return false
      const range = bodyRange(doc, body)
      if (!range) return false
      const scope = decorated ? parent.parent : parent
      const kind = node.name === 'ClassDefinition' ? 'class'
        : scope?.parent?.name === 'ClassDefinition' ? 'method' : 'function'
      visit(name, kind, includeDecorators && decorated ? parent.from : node.from, range.to, body)
    },
  })
}
