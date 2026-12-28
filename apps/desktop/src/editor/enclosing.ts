import type { syntaxTree } from '@codemirror/language'
import type { Text } from '@codemirror/state'

export type Tree = ReturnType<typeof syntaxTree>
export type Node = Tree['topNode']

export function isFunction(node: Node) {
  return node.name === 'FunctionDeclaration' || node.name === 'FunctionExpression' ||
    node.name === 'ArrowFunction' || node.name === 'MethodDeclaration' ||
    (node.name === 'Property' && !!node.getChild('ParamList'))
}

export function initializer(node: Node | null): Node | null {
  while (node?.name === 'ParenthesizedExpression' ||
         (node?.name === 'BinaryExpression' && (node.getChild('as') || node.getChild('satisfies')))) {
    node = node.getChild('Expression')
  }
  return node && isFunction(node) ? node : null
}

function variableAt(declaration: Node, pos: number) {
  let name: Node | null = null
  let fn: Node | null = null
  let start = declaration.from
  for (let child = declaration.firstChild; child; child = child.nextSibling) {
    if (child.name === ',') {
      if (pos < child.from) break
      name = fn = null
      start = child.to
    }
    if (child.name === 'VariableDefinition') name = child
    if (child.type.is('Expression')) fn = initializer(child)
  }
  if (fn && name) return { fn, name, start: start === declaration.from ? start : name.from }
}

function wrapped(fn: Node) {
  let outer = fn
  while (outer.parent?.name === 'ParenthesizedExpression' ||
         (outer.parent?.name === 'BinaryExpression' && (outer.parent.getChild('as') || outer.parent.getChild('satisfies')))) {
    outer = outer.parent
  }
  return outer
}

export function describe(fn: Node) {
  const body = fn.getChild('Block') ?? fn.getChild('Expression', 'Arrow')
  if (!body || body.from === body.to) return null
  if (body.name === 'Block' && (body.firstChild?.name !== '{' || body.lastChild?.name !== '}')) return null

  const outer = wrapped(fn)
  const parent = outer.parent
  let declaration = fn
  let start = fn.from
  let end = fn.to
  let name = fn.getChild('VariableDefinition')
  if (parent?.name === 'VariableDeclaration') {
    const binding = variableAt(parent, fn.from)
    if (binding && binding.fn.from === fn.from) {
      declaration = parent
      start = binding.start
      name = binding.name
      end = parent.getChild(',') ? outer.to : parent.to
    }
  } else if (parent?.name === 'ExportDeclaration' || parent?.name === 'Property' || parent?.name === 'PropertyDeclaration') {
    declaration = parent
    start = parent.from
    end = parent.to
    name ??= parent.getChild('default')
  }
  const method = ['MethodDeclaration', 'Property', 'PropertyDeclaration'].includes(declaration.name)
  if (method) {
    name = declaration.getChild('PropertyDefinition') ?? declaration.getChild('PrivatePropertyDefinition') ??
      declaration.getChild('String') ?? declaration.getChild('Number') ?? declaration.getChild('[')
  }
  if (declaration.parent?.name === 'ExportDeclaration' && start === declaration.from) {
    declaration = declaration.parent
    start = declaration.from
    name ??= declaration.getChild('default')
  }
  if (name && name.from === name.to) return null
  const nameEnd = name?.name === '[' ? declaration.getChild(']')?.to : name?.to
  return { fn, body, declaration, start, end, name, nameEnd, kind: method ? 'method' : 'function' }
}

export function enclosing(tree: Tree, doc: Text, head: number) {
  const line = doc.lineAt(head)
  const pos = Math.max(head, line.from + line.text.search(/\S/))
  let node: Node | null = tree.resolveInner(pos, pos === line.to ? -1 : 1)
  for (; node; node = node.parent) {
    const declaration = node.name === 'ExportDeclaration'
      ? node.getChild('FunctionDeclaration') ?? node.getChild('VariableDeclaration') ?? initializer(node.getChild('Expression'))
      : node
    if (!declaration) continue
    if (isFunction(declaration)) return describe(declaration)
    if (declaration.name === 'VariableDeclaration') {
      const binding = variableAt(declaration, pos)
      if (binding) return describe(binding.fn)
    }
    if (declaration.name === 'Property' || declaration.name === 'PropertyDeclaration') {
      const fn = initializer(declaration.getChild('Expression'))
      if (fn) return describe(fn)
    }
  }
  return null
}

export type Enclosing = NonNullable<ReturnType<typeof enclosing>>
