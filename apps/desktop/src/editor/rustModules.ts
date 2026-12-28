import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import { completeBlock, maxBlockLength } from './completeBlock'
import type { Node, Tree } from './enclosing'
import { parseSource } from './parseModule'
import { rustDirectCalls } from './rustBindings'
import { rustReader } from './rustLanguage'

type Import = NonNullable<BlockContext['imports']>[number]
const reserved = new Set(('as break const continue crate else enum extern false fn for if impl in let loop match ' +
  'mod move mut pub ref return self Self static struct super trait true type unsafe use where while async await ' +
  'dyn abstract become box do final macro override priv typeof unsized virtual yield try gen _').split(' '))

export function simpleRustName(name: string) {
  return /^[A-Za-z_][A-Za-z_0-9]{0,99}$/.test(name) && !reserved.has(name)
}

function shape(node: Node, ...names: string[]) {
  let child = node.firstChild
  for (const name of names) {
    if (child?.name !== name) return false
    child = child.nextSibling
  }
  return !child
}

export function rustDeclarations(doc: Text, tree: Tree) {
  if (tree.length !== doc.length || !completeBlock(tree.topNode)) return
  const names = new Set<string>()
  const modules = new Set<string>()
  const imports = new Map<string, Import>()
  const functions = new Map<string, Node>()
  for (let item = tree.topNode.firstChild; item; item = item.nextSibling) {
    if (item.name.endsWith('Comment')) continue
    const use = item.name === 'UseDeclaration'
    const path = use ? item.getChild('ScopedIdentifier') : item
    const id = path?.getChild('BoundIdentifier')
    if (!path || !id || names.size >= 2048) return
    const name = doc.sliceString(id.from, id.to)
    if (!simpleRustName(name) || names.has(name)) return
    names.add(name)
    if (use) {
      if (!shape(item, 'use', 'ScopedIdentifier', ';') ||
          !shape(path, 'self', '::', 'ScopeIdentifier', '::', 'BoundIdentifier')) return
      const scope = path.getChild('ScopeIdentifier')!
      const module = doc.sliceString(scope.from, scope.to)
      if (!simpleRustName(module)) return
      imports.set(name, { specifier: 'self::' + module, imported: name, local: name, line: doc.lineAt(item.from).number })
    } else if (item.name === 'ModItem' && shape(item, 'mod', 'BoundIdentifier', ';')) {
      modules.add('self::' + name)
    } else if (item.name === 'FunctionItem' && item.getChild('Block')) {
      functions.set(name, item)
    } else return
  }
  for (const row of imports.values()) if (!modules.has(row.specifier)) return
  return { functions, imports }
}

const cache = new WeakMap<Tree, { doc: Text, data: ReturnType<typeof rustDeclarations> }>()

export function rustImports(doc: Text, tree: Tree, fn: Node, id: Node, body: Node) {
  let saved = cache.get(tree)
  if (saved?.doc !== doc) {
    saved = { doc, data: rustDeclarations(doc, tree) }
    cache.set(tree, saved)
  }
  const imports = saved.data?.imports
  if (!imports?.size) return
  const calls = rustDirectCalls(doc, fn, id, body)
  if (!calls) return
  const used = new Set<Import>()
  for (const call of calls) {
    const row = imports.get(doc.sliceString(call.from, call.to))
    if (row) used.add(row)
  }
  if (used.size) return { imports: Array.from(used).slice(0, 32), partial: used.size > 32 }
}

export function rustModuleFile(path: string) {
  if (path.length > 512 || !path.endsWith('.rs')) return
  const parts = path.replace(/^\.\//, '').split('/')
  const file = parts.pop()!
  if (parts.some(part => !part || part.startsWith('.') || /[\\:\0\r\n]/.test(part))) return
  return file
}

export function rustExport(text: string, path: string, imported: string) {
  const file = rustModuleFile(path)
  if (!file || !simpleRustName(file.slice(0, -3)) || typeof imported !== 'string' ||
      !simpleRustName(imported) || typeof text !== 'string' || text.length > maxBlockLength) return
  const parsed = parseSource(text, rustReader.parser)
  if (!parsed) return
  const { doc, tree } = parsed
  const fn = rustDeclarations(doc, tree)?.functions.get(imported)
  const vis = fn?.getChild('Vis')
  if (!fn || !vis || !shape(vis, 'pub') || vis.nextSibling?.name !== 'fn') return
  const line = doc.lineAt(fn.from).number
  const endLine = doc.lineAt(fn.to - 1).number
  let before = fn.prevSibling
  let after = fn.nextSibling
  while (before?.name.endsWith('Comment')) before = before.prevSibling
  while (after?.name.endsWith('Comment')) after = after.nextSibling
  if ((before && doc.lineAt(before.to).number === line) || (after && doc.lineAt(after.from).number === endLine)) return
  const id = fn.getChild('BoundIdentifier')!
  if (!rustDirectCalls(doc, fn, id, fn.getChild('Block')!)) return
  const row = doc.lineAt(id.from)
  return {
    doc, tree, node: fn, range: { line, endLine },
    target: { line: row.number, column: id.from - row.from + 1, query: imported },
  }
}
