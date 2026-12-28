import type { Text } from '@codemirror/state'
import { callerIndex } from './callers'
import { initializer, isFunction, type Enclosing, type Node, type Tree } from './enclosing'

type Binding = { targetLine: number, targetOffset: number, target: Node, imported?: never } |
  { imported: Node, local: Node, targetLine?: never, targetOffset?: never, target?: never }
type Span = { from: number, to: number }

function topLevel(node: Node) {
  const parent = node.parent
  return parent?.name === 'Script' || (parent?.name === 'ExportDeclaration' && parent.parent?.name === 'Script')
}

function definition(doc: Text, name: Node): Binding | undefined {
  const parent = name.parent
  if (!parent) return
  const imported = parent.name === 'ImportGroup' ? parent.parent : parent
  if (imported?.name === 'ImportDeclaration') return { imported, local: name }
  if (!topLevel(parent)) return
  if (parent.name === 'FunctionDeclaration' && parent.getChild('Block')) {
    return { targetLine: doc.lineAt(name.from).number, targetOffset: name.from, target: parent }
  }
  if (parent.name !== 'VariableDeclaration' || !parent.getChild('const')) return
  for (let next = name.nextSibling; next && next.name !== ','; next = next.nextSibling) {
    if (!next.type.is('Expression')) continue
    const fn = initializer(next)
    if (fn) return { targetLine: doc.lineAt(name.from).number, targetOffset: name.from, target: fn }
  }
}

function writeTarget(cursor: ReturnType<Tree['cursor']>, doc: Text) {
  switch (cursor.name) {
    case 'AssignmentExpression':
    case 'PostfixExpression':
      return cursor.node.firstChild
    case 'UnaryExpression':
      if (cursor.node.firstChild?.name === 'delete' || ['++', '--'].includes(doc.sliceString(cursor.from, cursor.from + 2))) return cursor.node.lastChild
      break
    case 'ForOfSpec':
    case 'ForInSpec':
      return cursor.node.firstChild?.nextSibling
  }
}

function writtenGlobal(doc: Text, member: Node) {
  let node: Node | null = member
  let property: Node | null = null
  for (let depth = 0; node && depth < 32; depth++) {
    if (node.name === 'ParenthesizedExpression') node = node.getChild('Expression')
    else if (node.name === 'MemberExpression') {
      property = node.getChild('PropertyName') ?? node.getChild('String')
      node = node.firstChild
    } else {
      if (node.name !== 'VariableName' || node.to - node.from > 10) return
      let name = doc.sliceString(node.from, node.to)
      if (['globalThis', 'window', 'self'].includes(name) && property && property.to - property.from <= 9) {
        const quote = property.name === 'String' ? 1 : 0
        name = doc.sliceString(property.from + quote, property.to - quote)
      }
      if (name === 'Promise' || name === 'JSON') return name
      return
    }
  }
}

function shadowScope(node: Node) {
  let scope = node.parent
  if (scope?.name === 'FunctionDeclaration') scope = scope.parent
  while (scope && !isFunction(scope)) scope = scope.parent
  return scope
}

export function contextBindings(doc: Text, tree: Tree) {
  const calls = callerIndex(doc)
  const definitions = new Map<string, Binding>()
  const blocked = new Set<string>()
  const shadows = new Map<string, Span[]>()
  const typeNames = new Set<string>()
  let invalid = tree.length !== doc.length || tree.topNode.name !== 'Script'
  let partial = false
  let unsafe = false
  let count = 0
  const cursor = tree.cursor()
  do {
    if (cursor.type.isError) invalid = true
    if (++count > 100000) {
      partial = true
      if (count > 500000) invalid = true
      if (invalid) break
      continue
    }
    if (invalid || cursor.name === 'WithStatement') unsafe = true
    if (cursor.name === 'CallExpression') calls.record(cursor.node)
    let left = writeTarget(cursor, doc)
    while (left?.name === 'ParenthesizedExpression') left = left.getChild('Expression')
    if (left?.name === 'VariableName') blocked.add(doc.sliceString(left.from, left.to))
    if (left?.name === 'MemberExpression') {
      const global = writtenGlobal(doc, left)
      if (global) blocked.add(global)
    }
    if (left?.name === 'ObjectPattern' || left?.name === 'ArrayPattern') unsafe = true
    if (cursor.name !== 'VariableDefinition' && cursor.name !== 'TypeDefinition') continue
    const node = cursor.node
    const name = doc.sliceString(node.from, node.to)
    if (node.name === 'TypeDefinition') {
      typeNames.add(name)
      if (node.parent?.name !== 'EnumDeclaration') continue
    }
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

  function unshadowed(name: string, node: Node) {
    return !unsafe && !partial && !blocked.has(name) &&
      !shadows.get(name)?.some(range => range.from <= node.from && range.to >= node.to)
  }

  function resolve(node: Node) {
    if (node.to - node.from > 128) return
    const name = doc.sliceString(node.from, node.to)
    if (node.name === 'TypeName' && typeNames.has(name)) return
    if (unshadowed(name, node)) return definitions.get(name)
  }

  const isGlobal = (name: string, node: Node) => !definitions.has(name) && unshadowed(name, node)
  const callers = (block: Enclosing) => calls.find(block, resolve)
  return { resolve, isGlobal, callers, sites: calls.sites, partial, unsafe, invalid, hasBindings: definitions.size > 0 }
}

export type Bindings = ReturnType<typeof contextBindings>
