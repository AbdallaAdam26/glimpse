import type { BlockContext } from './blockContext'
import { matchesSnapshot } from './contextUpdates'
import { parseSource } from './parseModule'
import { simplePythonName } from './pythonBindings'
import { pythonExport, pythonRelativePath } from './pythonExports'
import { siblingReferences } from './pythonImports'
import { pythonReader } from './pythonStructure'

export function pythonTarget(text: string, path: string, block: BlockContext) {
  if (block?.kind !== 'function' || !simplePythonName(block.name)) return
  const file = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1)
  const found = pythonExport(text, file, block.name)
  if (!found || found.node.name !== 'FunctionDefinition' || found.node.parent?.name !== 'Script' ||
      found.range.line !== block.line || found.range.endLine !== block.endLine ||
      found.signature !== block.signature || !matchesSnapshot(block, path, found.doc)) return
  const range = block.sourceRanges?.find(item => item.kind === 'block')
  if (range && (range.from !== found.node.from || range.to !== found.to)) return
  return block.name
}

export function pythonCalls(text: string, path: string, exported: string) {
  const calls: { specifier: string; local: string; line: number; column: number }[] = []
  if (!simplePythonName(exported) || !pythonRelativePath(path)) return { calls, partial: true }
  if (text === '') return { calls, partial: false }
  const parsed = parseSource(text, pythonReader.parser)
  if (!parsed) return { calls, partial: true }
  const { doc, tree } = parsed
  const references = siblingReferences(doc, tree, path, tree.topNode)
  if (!references) return { calls, partial: true }
  for (const { row, reference } of references) {
    const { imported, specifier, local } = row.item
    if (imported !== exported || reference.from < row.node.to) continue
    const call = reference.parent
    if (call?.name !== 'CallExpression' || call.firstChild?.from !== reference.from) continue
    if (calls.length === 128) return { calls, partial: true }
    const line = doc.lineAt(reference.from)
    calls.push({ specifier, local, line: line.number, column: reference.from - line.from + 1 })
  }
  return { calls, partial: false }
}
