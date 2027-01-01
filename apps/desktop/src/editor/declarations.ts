import type { Node, Tree } from './enclosing'
import type { Translated } from './moreLanguages'

/** A named thing in a file: a function with its body, or a type or value around it. */
export type Declaration = {
  name: Node
  kind: string
  /** The whole declaration, and the place its comment would sit above. */
  node: Node
  outer: Node
  /** Only for functions that can be explained. */
  body?: Node
  params?: Node | null
  /** The type a method belongs to. */
  owner?: string
}

const found = new WeakMap<Tree, Declaration[]>()

const containers = new Set([
  'ClassBody', 'InterfaceBody', 'EnumBody', 'EnumBodyDeclarations', 'RecordBody',
  'NamespaceDefinition', 'LinkageSpecification', 'TemplateDeclaration', 'FieldDeclarationList', 'DeclarationList',
  'Declaration', 'FieldDeclaration', 'SpecList',
])
const types = new Map([
  ['ClassDeclaration', 'class'], ['InterfaceDeclaration', 'interface'], ['EnumDeclaration', 'enum'],
  ['RecordDeclaration', 'class'], ['AnnotationTypeDeclaration', 'interface'], ['TraitDeclaration', 'trait'],
  ['ClassSpecifier', 'class'], ['StructSpecifier', 'struct'], ['UnionSpecifier', 'union'], ['EnumSpecifier', 'enum'],
])

function children(node: Node) {
  const list: Node[] = []
  for (let child = node.firstChild; child; child = child.nextSibling) list.push(child)
  return list
}

/** C wraps a name in everything that changes its type, as in `char *(*name)(int)`. */
function declarator(node: Node): Node | null {
  for (let at: Node | null = node, depth = 0; at && depth < 16; depth++) {
    if (at.name === 'FunctionDeclarator') return at
    at = children(at).find(child => child.name.endsWith('Declarator')) ?? null
  }
  return null
}

export function declarations(tree: Tree, language: Translated, text: (node: Node) => string): Declaration[] {
  const cached = found.get(tree)
  if (cached) return cached
  const items: Declaration[] = []
  const add = (name: Node | null | undefined, kind: string, node: Node, outer: Node, more: Partial<Declaration> = {}) => {
    if (name && name.to > name.from && !name.type.isError) items.push({ name, kind, node, outer, ...more })
  }

  function visit(node: Node, owner: string | undefined, outer = node, depth = 0) {
    if (depth > 64) return
    const inside = (into = node, name = owner, around?: Node) => {
      for (const child of children(into)) visit(child, name, around ?? child, depth + 1)
    }
    const kind = types.get(node.name)
    if (kind) {
      const name = node.getChild('Definition') ?? node.getChild('TypeIdentifier') ?? node.getChild('Name') ?? node.getChild('Identifier')
      const body = children(node).find(child => child.name.endsWith('Body') || child.name.endsWith('DeclarationList') || child.name === 'EnumeratorList')
      if (!body) return
      add(name, kind, node, outer)
      return inside(body, name ? text(name) : owner)
    }
    switch (node.name) {
      case 'FunctionDecl':
      case 'MethodDecl': {
        const [first, second] = node.getChildren('Parameters')
        const method = node.name === 'MethodDecl'
        const receiver = method ? /(\w+)(?:\[[^\]]*\])?\s*\)$/.exec(text(first ?? node))?.[1] : undefined
        return add(node.getChild(method ? 'FieldName' : 'DefName'), method ? 'method' : 'function', node, outer,
          { body: node.getChild('Block') ?? undefined, params: method ? second : first, owner: receiver })
      }
      case 'TypeSpec':
        return add(node.getChild('DefName'), node.getChild('StructType') ? 'struct' : node.getChild('InterfaceType') ? 'interface' : 'type', node, outer)
      case 'TypeDecl':
        return inside(node, owner, node.getChild('SpecList') ? undefined : outer)
      case 'ConstDecl':
      case 'VarDecl':
        return inside()
      case 'ConstSpec':
      case 'VarSpec':
        for (const name of node.getChildren('DefName')) if (text(name) !== '_') add(name, node.name === 'ConstSpec' ? 'constant' : 'variable', node, outer)
        return
      case 'MethodDeclaration':
      case 'ConstructorDeclaration':
        return add(node.getChild('Definition') ?? node.getChild('Name'), 'method', node, outer, {
          body: node.getChild('Block') ?? node.getChild('ConstructorBody') ?? undefined,
          params: node.getChild('FormalParameters') ?? node.getChild('ParamList'), owner })
      case 'ConstDeclaration':
        if (!owner) for (const item of node.getChildren('VariableDeclarator')) add(item.getChild('Name'), 'constant', node, outer)
        return
      case 'FunctionDefinition': {
        if (language === 'php') {
          return add(node.getChild('Name'), 'function', node, outer, { body: node.getChild('Block') ?? undefined, params: node.getChild('ParamList') })
        }
        const fn = declarator(node)
        const name = fn?.firstChild
        if (!fn || !name) return
        const scope = name.name === 'ScopedIdentifier' ? text(name).split('::').at(-2) : owner
        return add(name, scope ? 'method' : 'function', node, outer,
          { body: node.getChild('CompoundStatement') ?? undefined, params: fn.getChild('ParameterList'), owner: scope })
      }
      case 'TypeDefinition': {
        const name = node.getChildren('TypeIdentifier').at(-1)
        for (const child of children(node)) if (types.has(child.name) && !child.getChild('TypeIdentifier')) return add(name, types.get(child.name)!, node, outer)
        inside()
        return add(name, 'type', node, outer)
      }
      case 'NamespaceDefinition': {
        const body = node.getChild('CompoundStatement') ?? node.getChild('Block')
        if (body) {
          add(language === 'c' ? node.getChild('Identifier') : null, 'namespace', node, outer)
          inside(body)
        }
        return
      }
      case 'LinkageSpecification': {
        const body = node.getChild('CompoundStatement') ?? node.getChild('DeclarationList')
        return inside(body ?? node)
      }
      case 'TemplateDeclaration':
        return inside(node, owner, node)
      // PHP often defines a function only if nothing else has.
      case 'IfStatement':
      case 'Block':
      case 'ColonBlock':
        if (language === 'php') inside()
        return
      default:
        if (containers.has(node.name)) inside()
    }
  }

  for (const child of children(tree.topNode)) visit(child, undefined)
  found.set(tree, items)
  return items
}
