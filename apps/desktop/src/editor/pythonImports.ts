import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { Node, Tree } from './enclosing'
import { pythonNames, simplePythonName } from './pythonBindings'
import type { SourceRange } from './sourceRanges'

type Import = NonNullable<BlockContext['imports']>[number]

function relativeImport(doc: Text, node: Node, path: string) {
  if (node.to - node.from > 512 || doc.lineAt(node.from).from !== node.from) return
  const match = /^from[ \t]+\.(\w+)[ \t]+import[ \t]+(\w+)(?:[ \t]+as[ \t]+(\w+))?$/.exec(doc.sliceString(node.from, node.to))
  if (!match) return
  const [, module, imported, local = imported] = match
  if (![module, imported, local].every(simplePythonName) || path.split('/').at(-1) === module + '.py') return
  const binding = node.lastChild
  if (binding?.name !== 'VariableName' || doc.sliceString(binding.from, binding.to) !== local) return
  const line = doc.lineAt(node.from).number
  return { item: { specifier: '.' + module, imported, local, line }, node, at: binding.from }
}

export function pythonImports(doc: Text, tree: Tree, body: Node, path: string) {
  if (!path.endsWith('.py') || doc.length > 256000) return
  const candidates = new Map<string, number>()
  const rows = new Map<string, NonNullable<ReturnType<typeof relativeImport>>>()
  let scanned = 0
  for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
    if (++scanned > 4096) return
    if (node.name !== 'ImportStatement') continue
    const row = relativeImport(doc, node, path)
    if (!row) continue
    candidates.set(row.item.local, row.at)
    rows.set(row.item.local, row)
  }
  const names = pythonNames(doc, tree, candidates, body)
  if (!names) return
  const imports: Import[] = []
  const ranges: SourceRange[] = []
  for (const name of names.used) {
    if (names.blocked.has(name)) continue
    if (imports.length === 16) return { imports, ranges, partial: true }
    const { item, node } = rows.get(name)!
    imports.push(item)
    ranges.push({ kind: 'import', label: name, from: node.from, to: node.to, line: item.line, endLine: item.line })
  }
  if (imports.length) return { imports, ranges, partial: false }
}
