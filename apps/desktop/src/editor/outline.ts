import { declarations } from './declarations'
import { translatedLanguage } from './moreLanguages'
import { rustTree } from './rustLanguage'
import { visitRust } from './rustStructure'
import type { syntaxTree } from '@codemirror/language'
import { pythonTree, visitPython } from './pythonStructure'
import type { Text } from '@codemirror/state'

export type OutlineItem = { name: string, kind: string, line: number, endLine: number }
type Tree = ReturnType<typeof syntaxTree>
type Node = Tree['topNode']

const members = new Set(['MethodDeclaration', 'MethodType', 'Property', 'PropertyDeclaration'])
const named = new Map([
  ['FunctionDeclaration', 'function'],
  ['AmbientFunctionDeclaration', 'function'],
  ['ClassDeclaration', 'class'],
  ['InterfaceDeclaration', 'interface'],
  ['EnumDeclaration', 'enum'],
  ['TypeAliasDeclaration', 'type'],
  ['NamespaceDeclaration', 'namespace'],
])

function expressionKind(node: Node | null): string | undefined {
  if (!node) return
  switch (node.name) {
    case 'FunctionExpression':
    case 'ArrowFunction':
      return 'function'
    case 'ClassExpression':
      return 'class'
    case 'ParenthesizedExpression':
      return expressionKind(node.getChild('Expression'))
    case 'BinaryExpression':
      if (node.getChild('as') || node.getChild('satisfies')) return expressionKind(node.firstChild)
  }
}

function binding(name: Node) {
  let pattern = name
  while (pattern.parent && ['PatternProperty', 'ObjectPattern', 'ArrayPattern'].includes(pattern.parent.name)) {
    pattern = pattern.parent
  }
  const declaration = pattern.parent
  if (declaration?.name !== 'VariableDeclaration') return
  let value = pattern
  for (let next = pattern.nextSibling; next && next.name !== ',' && next.name !== ';'; next = next.nextSibling) {
    if (!next.name.endsWith('Comment')) value = next
  }
  const kind = pattern === name && expressionKind(value)
  if (kind) return { kind, end: value.to }

  const scope = declaration.parent
  if (scope?.name === 'Script' || scope?.name === 'ExportDeclaration' ||
      scope?.name === 'AmbientDeclaration' || scope?.parent?.name === 'NamespaceDeclaration') {
    return { kind: declaration.getChild('const') ? 'constant' : 'variable', end: value.to }
  }
}

export function outline(doc: Text, tree: Tree): OutlineItem[] {
  const items: OutlineItem[] = []
  visitSymbols(doc, tree, item => items.push(item))
  return items
}

export function visitSymbols(doc: Text, tree: Tree, visit: (item: OutlineItem, from: number, to: number, name: Node) => void) {
  function add(name: Node | null, kind: string, from: number, to: number, nameEnd = name?.to) {
    if (!name || name.from === name.to || name.type.isError) return
    visit({
      name: doc.sliceString(name.from, nameEnd),
      kind,
      line: doc.lineAt(from).number,
      endLine: doc.lineAt(Math.max(from, to - 1)).number,
    }, from, to, name)
  }

  if (rustTree(tree)) return visitRust(doc, tree, (name, kind, from, to) => add(name, kind, from, to))
  if (pythonTree(tree)) return visitPython(doc, tree, (name, kind, from, to) => add(name, kind, from, to))
  const language = translatedLanguage(tree)
  if (language) {
    for (const { name, kind, node } of declarations(tree, language, node => doc.sliceString(node.from, node.to))) add(name, kind, node.from, node.to)
    return
  }
  tree.iterate({
    enter(ref) {
      const kind = named.get(ref.name)
      if (kind) {
        const node = ref.node
        const name = node.getChild('VariableDefinition') ?? node.getChild('TypeDefinition') ?? node.getChild('String')
        const last = kind === 'namespace' ? node.getChildren('PropertyDefinition').at(-1) : null
        add(name, kind, node.from, node.to, last?.to)
      } else if (ref.name === 'VariableDefinition') {
        const symbol = binding(ref.node)
        if (symbol) add(ref.node, symbol.kind, ref.from, symbol.end)
      } else if (members.has(ref.name)) {
        const node = ref.node
        if (ref.name === 'Property' || ref.name === 'PropertyDeclaration') {
          if (!node.getChild('ParamList') && !node.getChild('ArrowFunction') && !node.getChild('FunctionExpression')) return
        }
        const name = node.getChild('PropertyDefinition') ?? node.getChild('PrivatePropertyDefinition') ??
          node.getChild('String') ?? node.getChild('Number') ?? node.getChild('[')
        add(name, 'method', node.from, node.to, name?.name === '[' ? node.getChild(']')?.to : undefined)
      }
    },
  })
}
