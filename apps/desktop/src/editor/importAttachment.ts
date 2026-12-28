import { attachmentLineCount, attachmentRange } from './attachmentRange'
import type { Node } from './enclosing'
import { exportDeclaration } from './exports'

function pythonEnd(node: Node) {
  let last = node
  while (!last.type.is('Expression') && last.lastChild) {
    if (last.name === 'StatementGroup') return
    last = last.lastChild
  }
  if (last.name === 'Comment' || (last.name === 'Ellipsis' && last.parent?.name === 'ExpressionStatement')) return
  return last.to
}

function declarationEnd(node: Node) {
  if (node.name === 'FunctionItem') return node.to
  if (node.name === 'FunctionDefinition' || node.name === 'ClassDefinition') return pythonEnd(node)
  if (node.name !== 'ExportDeclaration') return
  if (node.getChild('FunctionDeclaration') || node.getChild('ClassDeclaration') ||
      node.getChild('EnumDeclaration') || node.getChild('ArrowFunction')) return node.to
  const variable = node.getChild('VariableDeclaration')
  if (variable && variable.getChildren('VariableDefinition').length === 1 && !variable.getChild(',')) return node.to
}

export function importAttachment(text: string, relativePath: string, imported: string) {
  if (!attachmentLineCount(text)) return null
  const resolved = exportDeclaration(text, relativePath, imported)
  if (!resolved) return null
  const { doc, node, range: { line, endLine } } = resolved
  const from = node.parent?.name === 'DecoratedStatement' ? node.parent.from : node.from
  const to = declarationEnd(node)
  if (!to || doc.lineAt(from).number !== line || doc.lineAt(to - 1).number !== endLine) return null
  if (/[^ \t]/.test(doc.sliceString(doc.line(line).from, from)) ||
      /[^ \t]/.test(doc.sliceString(to, doc.line(endLine).to))) return null
  return attachmentRange(text, line, endLine)
}
