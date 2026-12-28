import { javascript } from '@codemirror/lang-javascript'
import { Text } from '@codemirror/state'
import type { Node } from './enclosing'
import { identifier, sourceExtension, sourcePath } from './modulePaths'

function parse(source: string, path: string) {
  const parser = javascript({ typescript: /\.[cm]?tsx?$/i.test(path), jsx: /x$/i.test(path) }).language.parser
  const pending = parser.startParse(source)
  const deadline = performance.now() + 50
  while (performance.now() < deadline) {
    const tree = pending.advance()
    if (!tree) continue
    const cursor = tree.cursor()
    let count = 0
    do {
      if (++count > 100000 || cursor.type.isError) return
    } while (cursor.next())
    return tree.topNode
  }
}

function exportedName(node: Node) {
  let next = node.nextSibling
  while (next?.name === 'BlockComment' || next?.name === 'LineComment') next = next.nextSibling
  return next?.name !== 'as'
}

function declarationOf(item: Node) {
  return item.getChild('FunctionDeclaration') ?? item.getChild('ClassDeclaration') ??
    item.getChild('VariableDeclaration') ?? item.getChild('EnumDeclaration') ?? item.getChild('Expression')
}

function direct(node: Node) {
  switch (node.name) {
    case 'FunctionDeclaration': return !!node.getChild('Block')
    case 'ClassDeclaration': return !!node.getChild('ClassBody')
    case 'EnumDeclaration': return !!node.getChild('EnumBody')
    case 'VariableDeclaration': return !node.getChild(',') && !!node.getChild('Equals')
    default: return node.type.is('Expression') && node.name !== 'VariableName'
  }
}

const bindingContainers = new Set([
  'ExportDeclaration', 'VariableDeclaration', 'FunctionDeclaration', 'ClassDeclaration', 'EnumDeclaration',
  'ImportDeclaration', 'ImportGroup', 'ObjectPattern', 'ArrayPattern', 'PatternProperty', 'AmbientDeclaration',
  'AmbientFunctionDeclaration',
])

function uniqueBinding(root: Node, local: Node, source: string) {
  const name = source.slice(local.from, local.to)
  const scan = root.cursor()
  let descend = true
  while (scan.next(descend)) {
    descend = bindingContainers.has(scan.name)
    if (scan.name !== 'VariableDefinition' && scan.name !== 'TypeDefinition') continue
    const other = source.slice(scan.from, scan.to)
    if (other.includes('\\') || (scan.from !== local.from && other === name)) return false
  }
  return true
}

export function findExport(text: string, relativePath: string, imported: string): { line: number, endLine: number } | null {
  if (typeof relativePath !== 'string' || typeof imported !== 'string' || typeof text !== 'string') return null
  const path = relativePath.replace(/^\.\//, '')
  if (!sourcePath(path) || !sourceExtension.test(path) || !identifier.test(imported) ||
      !text || text.length > 256000 || text.includes('\0')) return null
  const source = text.replace(/\r\n?/g, '\n')
  const root = parse(source, path)
  if (!root) return null
  const value = (node: Node) => source.slice(node.from, node.to)
  let found: Node | undefined
  let local: Node | null = null
  for (let item = root.firstChild; item; item = item.nextSibling) {
    if (item.name !== 'ExportDeclaration') continue
    const group = item.getChild('ExportGroup')
    if (group?.getChildren('VariableName').some(name => value(name) === imported && exportedName(name))) return null
    if (item.getChild('Star') && item.getChildren('VariableName').some(name => value(name) === imported)) return null
    const declaration = declarationOf(item)
    if (!declaration) continue
    const name = declaration.getChild('VariableDefinition') ?? declaration.getChild('TypeDefinition')
    if (item.getChild('default') ? imported !== 'default' : !name || value(name) !== imported) continue
    if (found || !direct(declaration)) return null
    found = item
    local = name
  }
  if (!found || (local && !uniqueBinding(root, local, source))) return null
  const doc = Text.of(source.split('\n'))
  return { line: doc.lineAt(found.from).number, endLine: doc.lineAt(found.to - 1).number }
}
