import type { Text } from '@codemirror/state'
import type { Node, Tree } from './enclosing'

const kinds = new Map([
  ['FunctionItem', 'function'], ['ModItem', 'module'], ['TraitItem', 'trait'],
  ['StructItem', 'struct'], ['UnionItem', 'union'], ['EnumItem', 'enum'],
  ['TypeItem', 'type'], ['AssociatedType', 'type'], ['ConstItem', 'constant'],
  ['StaticItem', 'static'], ['MacroDefinition', 'macro'], ['DeclarativeMacroItem', 'macro'],
])

const errors = new WeakMap<Tree, Set<number>>()

function invalidItems(tree: Tree) {
  const cached = errors.get(tree)
  if (cached) return cached
  const invalid = new Set<number>()
  let errorCount = 0
  const starts: number[] = []
  tree.iterate({
    enter(ref) {
      if (ref.type.isError) errorCount++
      if (kinds.has(ref.name)) starts.push(errorCount)
    },
    leave(ref) {
      if (kinds.has(ref.name) && starts.pop() !== errorCount) invalid.add(ref.from)
    },
  })
  errors.set(tree, invalid)
  return invalid
}

function itemName(node: Node) {
  switch (node.name) {
    case 'FunctionItem':
    case 'ModItem':
    case 'ConstItem':
    case 'StaticItem':
    case 'DeclarativeMacroItem':
      return node.getChild('BoundIdentifier')
    case 'MacroDefinition':
      return node.getChild('Identifier')
    default:
      return node.getChild('TypeIdentifier')
  }
}

function owner(node: Node) {
  const parent = node.parent?.name === 'AttributeItem' ? node.parent.parent : node.parent
  return parent?.name === 'DeclarationList' ? parent.parent?.name : parent?.name
}

export function visitRust(doc: Text, tree: Tree, visit: (
  name: Node, kind: string, from: number, to: number, item: Node,
) => void) {
  if (tree.length !== doc.length) return
  const invalid = invalidItems(tree)
  tree.iterate({
    enter(ref) {
      const kind = kinds.get(ref.name)
      if (!kind) return
      if (invalid.has(ref.from)) return ref.name === 'FunctionItem' ? false : undefined
      const node = ref.node
      const name = itemName(node)
      if (!name || !/^(?:r#)?[_\p{XID_Start}]\p{XID_Continue}*$/u.test(doc.sliceString(name.from, name.to))) return false
      const scope = owner(node)
      if (kind === 'function' && !node.getChild('Block') && scope !== 'TraitItem' && scope !== 'ForeignDeclarationList') return
      const method = kind === 'function' && (scope === 'ImplItem' || scope === 'TraitItem')
      visit(name, method ? 'method' : kind, node.from, node.to, node)
    },
  })
}
