import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { Bindings } from './contextBindings'
import { isFunction, type Node } from './enclosing'
import { identifier, sourcePath } from './modulePaths'

type Reference = NonNullable<BlockContext['imports']>[number]

function previous(node: Node) {
  let token = node.prevSibling
  while (token?.name === 'BlockComment' || token?.name === 'LineComment') token = token.prevSibling
  return token
}

function reference(doc: Text, declaration: Node, binding: Node): Reference | undefined {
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

function valueUse(node: Node) {
  const parent = node.parent
  if (node.name === 'VariableName') return parent?.name !== 'TypeofType'
  if (node.name === 'PropertyDefinition') return parent?.name === 'Property' && !node.nextSibling && !node.prevSibling
  return node.name === 'JSXIdentifier' && (parent?.name === 'JSXOpenTag' || parent?.name === 'JSXSelfClosingTag')
}

export function contextImports(doc: Text, fn: Node, bindings: Bindings) {
  const imports: Reference[] = []
  if (bindings.unsafe || bindings.partial || !bindings.hasImports) return { imports, partial: false }
  const seen = new Set<string>()
  const scan = fn.cursor()
  let descend = true
  let visited = 0
  while (scan.next(descend) && scan.from < fn.to) {
    if (++visited > 25000) return { imports, partial: true }
    const node = scan.node
    descend = !isFunction(node) && node.name !== 'ClassDeclaration' && node.name !== 'ClassExpression' &&
      node.name !== 'TypeAnnotation' && node.name !== 'TypeofType' && node.name !== 'TypeAliasDeclaration'
    if (!valueUse(node) || node.to - node.from > 128) continue
    const name = doc.sliceString(node.from, node.to)
    if (seen.has(name) || (node.name === 'JSXIdentifier' && !/^[A-Z]/.test(name))) continue
    seen.add(name)
    const binding = bindings.resolve(node)
    if (!binding?.imported) continue
    const row = reference(doc, binding.imported, binding.local)
    if (!row) continue
    if (imports.length === 32) return { imports, partial: true }
    imports.push(row)
  }
  return { imports, partial: false }
}
