import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { Node } from './enclosing'
import { identifier, sourcePath } from './modulePaths'

type Reference = NonNullable<BlockContext['imports']>[number]

function previous(node: Node) {
  let token = node.prevSibling
  while (token?.name === 'BlockComment' || token?.name === 'LineComment') token = token.prevSibling
  return token
}

export function typeImport(declaration: Node, local: Node) {
  if (declaration.getChild('type')) return true
  let before = previous(local)
  if (before?.name === 'as') {
    const original = previous(before)
    if (original) before = previous(original)
  }
  return before?.name === 'type'
}

export function peekReference(doc: Text, declaration: Node, binding: Node): Reference | undefined {
  if (declaration.parent?.name !== 'Script' || declaration.to - declaration.from > 8192 ||
      declaration.getChild('type') || declaration.getChild('Star') || !declaration.getChild('from')) return
  const literal = declaration.getChild('String')
  if (!literal || literal.to - literal.from > 516) return
  const specifier = doc.sliceString(literal.from + 1, literal.to - 1)
  if (!specifier.startsWith('./') && !specifier.startsWith('../')) return
  if (specifier.split('/').length > 64 || !sourcePath(specifier.replace(/^(?:\.\/|(?:\.\.\/)+)/, ''))) return

  const local = doc.sliceString(binding.from, binding.to)
  if (!identifier.test(local)) return
  let imported = 'default'
  if (binding.parent?.name === 'ImportGroup') {
    let before = previous(binding)
    imported = local
    if (before?.name === 'as') {
      const original = previous(before)
      if (!original || !['VariableName', 'default'].includes(original.name)) return
      imported = doc.sliceString(original.from, original.to)
      before = previous(original)
    }
    if (!identifier.test(imported) || (before?.name !== '{' && before?.name !== ',')) return
  }
  return { specifier, imported, local, line: doc.lineAt(declaration.from).number }
}
