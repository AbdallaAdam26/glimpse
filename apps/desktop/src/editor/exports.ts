import { rustExport } from './rustModules'
import { pythonExport } from './pythonExports'
import type { Node } from './enclosing'
import { identifier, sourcePath } from './modulePaths'
import { parseModule } from './parseModule'
import { validQuery, type TextTarget } from './textTarget'

export { namedForward } from './namedForward'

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

export function directExport(root: Node, source: string, imported: string) {
  const value = (node: Node) => source.slice(node.from, node.to)
  let found: Node | undefined
  let local: Node | null = null
  for (let item = root.firstChild; item; item = item.nextSibling) {
    if (item.name !== 'ExportDeclaration') continue
    const group = item.getChild('ExportGroup')
    if (group?.getChildren('String').some(name => exportedName(name) &&
        (value(name).includes('\\') || value(name).slice(1, -1) === imported))) return null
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
  return found
}

function resolveExport(text: string, relativePath: string, imported: string) {
  if (typeof relativePath !== 'string' || typeof imported !== 'string' || typeof text !== 'string') return null
  const path = relativePath.replace(/^\.\//, '')
  if (!sourcePath(path) || !identifier.test(imported)) return null
  const parsed = parseModule(text, path)
  if (!parsed) return null
  const { tree, source, doc } = parsed
  const found = directExport(tree.topNode, source, imported)
  return found ? { found, doc, source, tree } : null
}

export function exportDeclaration(text: string, relativePath: string, imported: string) {
  if (typeof relativePath !== 'string') return null
  if (relativePath.endsWith('.py')) return pythonExport(text, relativePath, imported)
  if (relativePath.endsWith('.rs')) return rustExport(text, relativePath, imported)
  const resolved = resolveExport(text, relativePath, imported)
  if (!resolved) return null
  const { found, doc, tree } = resolved
  return { doc, tree, node: found, range: { line: doc.lineAt(found.from).number, endLine: doc.lineAt(found.to - 1).number } }
}

export function findExport(text: string, relativePath: string, imported: string): { line: number, endLine: number } | null {
  return exportDeclaration(text, relativePath, imported)?.range ?? null
}

export function findExportTarget(text: string, relativePath: string, imported: string): TextTarget | null {
  if (typeof relativePath === 'string' && relativePath.endsWith('.py')) return pythonExport(text, relativePath, imported)?.target ?? null
  if (typeof relativePath === 'string' && relativePath.endsWith('.rs')) return rustExport(text, relativePath, imported)?.target ?? null
  const resolved = resolveExport(text, relativePath, imported)
  if (!resolved) return null
  const { found, doc, source } = resolved
  const declaration = declarationOf(found)
  if (!declaration) return null
  const named = imported !== 'default' || declaration.name === 'FunctionDeclaration' || declaration.name === 'ClassDeclaration'
  const name = named && (declaration.getChild('VariableDefinition') ?? declaration.getChild('TypeDefinition'))
  const target = name || found.getChild('default')
  if (!target) return null
  const query = source.slice(target.from, target.to)
  if (!validQuery(query)) return null
  const row = doc.lineAt(target.from)
  return { line: row.number, column: target.from - row.from + 1, query }
}
