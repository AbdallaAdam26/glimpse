import type { Text } from '@codemirror/state'
import { initializer, isFunction, type Node, type Tree } from './enclosing'

type Binding = { targetLine?: number, imported?: Node }
type Span = { from: number, to: number }

function topLevel(node: Node) {
  const parent = node.parent
  return parent?.name === 'Script' || (parent?.name === 'ExportDeclaration' && parent.parent?.name === 'Script')
}

function definition(doc: Text, name: Node): Binding | undefined {
  const parent = name.parent
  if (!parent) return
  const imported = parent.name === 'ImportGroup' ? parent.parent : parent
  if (imported?.name === 'ImportDeclaration') return { imported }
  if (!topLevel(parent)) return
  if (parent.name === 'FunctionDeclaration' && parent.getChild('Block')) {
    return { targetLine: doc.lineAt(parent.from).number }
  }
  if (parent.name !== 'VariableDeclaration' || !parent.getChild('const')) return
  for (let next = name.nextSibling; next && next.name !== ','; next = next.nextSibling) {
    if (next.type.is('Expression') && initializer(next)) return { targetLine: doc.lineAt(name.from).number }
  }
}

function writeTarget(cursor: ReturnType<Tree['cursor']>, doc: Text) {
  switch (cursor.name) {
    case 'AssignmentExpression':
    case 'PostfixExpression':
      return cursor.node.firstChild
    case 'UnaryExpression':
      if (['++', '--'].includes(doc.sliceString(cursor.from, cursor.from + 2))) return cursor.node.lastChild
      break
    case 'ForOfSpec':
    case 'ForInSpec':
      return cursor.node.firstChild?.nextSibling
  }
}

function shadowScope(node: Node) {
  let scope = node.parent
  if (scope?.name === 'FunctionDeclaration') scope = scope.parent
  while (scope && !isFunction(scope)) scope = scope.parent
  return scope
}

export function contextBindings(doc: Text, tree: Tree) {
  const definitions = new Map<string, Binding>()
  const blocked = new Set<string>()
  const shadows = new Map<string, Span[]>()
  let partial = false
  let unsafe = false
  let count = 0
  const cursor = tree.cursor()
  do {
    if (++count > 100000) {
      partial = true
      break
    }
    if (cursor.type.isError || cursor.name === 'WithStatement') unsafe = true
    let left = writeTarget(cursor, doc)
    while (left?.name === 'ParenthesizedExpression') left = left.getChild('Expression')
    if (left?.name === 'VariableName') blocked.add(doc.sliceString(left.from, left.to))
    if (left?.name === 'ObjectPattern' || left?.name === 'ArrayPattern') unsafe = true
    if (cursor.name !== 'VariableDefinition' && cursor.name !== 'TypeDefinition') continue
    const node = cursor.node
    if (node.name === 'TypeDefinition' && node.parent?.name !== 'EnumDeclaration') continue
    const name = doc.sliceString(node.from, node.to)
    if (name.includes('\\')) unsafe = true
    const binding = definition(doc, node)
    if (binding) {
      if (definitions.has(name)) blocked.add(name)
      else definitions.set(name, binding)
    } else {
      const scope = shadowScope(node)
      if (!scope) blocked.add(name)
      else {
        const ranges = shadows.get(name) ?? []
        ranges.push({ from: scope.from, to: scope.to })
        shadows.set(name, ranges)
      }
    }
  } while (cursor.next())

  function resolve(node: Node) {
    if (unsafe || partial || node.to - node.from > 128) return
    const name = doc.sliceString(node.from, node.to)
    if (blocked.has(name) || shadows.get(name)?.some(range => range.from <= node.from && range.to >= node.to)) return
    return definitions.get(name)
  }
  return { resolve, partial, unsafe }
}

export type Bindings = ReturnType<typeof contextBindings>
