import { initializer, type Node, type Tree } from './enclosing'

type Declaration = { name: Node, kind: string, fn?: Node, scope?: Node }

function declaration(node: Node, python: boolean): Declaration | undefined {
  const name = node.getChild(python ? 'VariableName' : 'VariableDefinition')
  switch (node.name) {
    case 'ClassDeclaration':
    case 'ClassDefinition':
      if (name) return { name, kind: 'class', scope: node.getChild('ClassBody') ?? node.getChild('Body') ?? undefined }
      break
    case 'FunctionDefinition':
    case 'FunctionDeclaration':
      if (name) return { name, kind: 'function', fn: node }
      break
    case 'VariableDeclaration': {
      if (!name || node.getChild(',')) return
      const value = node.getChild('Expression')
      if (value?.name === 'ObjectExpression') return { name, kind: 'object', scope: value }
      return { name, kind: 'function', fn: initializer(value) ?? undefined }
    }
    case 'Property':
    case 'PropertyDeclaration':
    case 'MethodDeclaration': {
      const key = node.getChild('PropertyDefinition') ?? node.getChild('PrivatePropertyDefinition')
      if (!key || node.getChild('[')) return
      const kind = (node.getChild('static') ? 'static-' : '') +
        (node.getChild('get') ? 'get' : node.getChild('set') ? 'set' : 'method')
      const fn = node.getChild('ParamList') ? node : initializer(node.getChild('Expression'))
      return { name: key, kind, fn: fn ?? undefined }
    }
  }
}

function otherBindings(node: Node, python: boolean, reserve: (name: Node) => void) {
  if (python && !node.name.endsWith('Statement')) return
  if (!python && !['VariableDeclaration', 'AmbientDeclaration', 'ImportDeclaration'].includes(node.name)) return
  node.cursor().iterate(ref => {
    if (!python) {
      if (ref.name === 'VariableDefinition') reserve(ref.node)
      if (ref.type.is('Expression') || ref.name === 'ParamList') return false
    } else if (ref.name === 'FunctionDefinition' || ref.name === 'ClassDefinition' || ref.name === 'AssignStatement') {
      const binding = ref.name === 'AssignStatement' ? ref.node.firstChild : ref.node.getChild('VariableName')
      if (binding?.name === 'VariableName') reserve(binding)
      return false
    }
  })
}

function unwrap(node: Node) {
  if (node.name === 'ExportDeclaration') return node.getChild('FunctionDeclaration') ??
    node.getChild('VariableDeclaration') ?? node.getChild('ClassDeclaration')
  if (node.name === 'DecoratedStatement') return node.getChild('FunctionDefinition') ?? node.getChild('ClassDefinition')
  return node
}

export function qualifiedBlocks(tree: Tree, source: string, python: boolean) {
  const blocks = new Map<string, Node>()
  let remaining = 4096

  function visit(scope: Node, parent: string) {
    const members = new Map<string, Declaration | null>()
    function record(identifier: Node, entry: Declaration | null) {
      if (--remaining < 0 || identifier.to - identifier.from > 128) {
        remaining = -1
        return
      }
      const name = source.slice(identifier.from, identifier.to)
      if (name.includes('\\')) remaining = -1
      const key = python ? name.normalize('NFKC') : name
      members.set(key, members.has(key) ? null : entry)
    }
    for (let item = scope.firstChild; item; item = item.nextSibling) {
      const node = unwrap(item)
      if (!node) continue
      const entry = declaration(node, python)
      if (entry) record(entry.name, entry)
      else {
        if (node.name === 'Property' || node.name === 'MethodDeclaration' || node.name === 'PropertyDeclaration') return
        otherBindings(node, python, name => record(name, null))
      }
      if (remaining < 0) return
    }
    for (const [name, entry] of members) {
      if (!entry || remaining < 0) continue
      const key = parent + '/' + entry.kind + ':' + name
      if (key.length > 1024) continue
      const { fn } = entry
      if (fn) blocks.set(key, fn)
      const body = entry.scope ?? fn?.getChild('Block') ?? fn?.getChild('Body')
      if (body) visit(body, key)
    }
  }

  visit(tree.topNode, '')
  return remaining < 0 ? null : blocks
}
