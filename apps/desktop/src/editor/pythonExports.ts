import { parseSource } from './parseModule'
import { pythonNames, simplePythonName } from './pythonBindings'
import { bodyRange, pythonReader } from './pythonStructure'

export function pythonExport(text: string, path: string, imported: string) {
  if (path.length > 512) return null
  const parts = (path.startsWith('./') ? path.slice(2) : path).split('/')
  const module = parts.pop()!.slice(0, -3)
  if (!simplePythonName(module) || !simplePythonName(imported) ||
      parts.some(part => !part || part.startsWith('.') || /[\\:\0\r\n]/.test(part))) return null
  const parsed = parseSource(text, pythonReader.parser)
  if (!parsed) return null
  const { doc, tree, source } = parsed
  for (let root = tree.topNode.firstChild; root; root = root.nextSibling) {
    const node = root.name === 'DecoratedStatement'
      ? root.getChild('FunctionDefinition') ?? root.getChild('ClassDefinition') : root
    if (!node || (node.name !== 'FunctionDefinition' && node.name !== 'ClassDefinition')) continue
    const name = node.getChild('VariableName')
    if (!name || source.slice(name.from, name.to) !== imported) continue
    const line = doc.lineAt(root.from)
    const row = doc.lineAt(name.from)
    const body = node.getChild('Body')
    const range = body && bodyRange(doc, body)
    if (!range || line.from !== root.from || doc.lineAt(node.from).from !== node.from) return null
    const names = pythonNames(doc, tree, new Map([[imported, name.from]]))
    if (!names || names.blocked.has(imported)) return null
    return {
      range: { line: line.number, endLine: doc.lineAt(range.to - 1).number },
      target: { line: row.number, column: name.from - row.from + 1, query: imported },
    }
  }
  return null
}
