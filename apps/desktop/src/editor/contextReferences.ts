import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import { directCallee } from './callers'
import type { Bindings } from './contextBindings'
import { peekReference, typeImport } from './contextImports'
import { isFunction, type Enclosing, type Node } from './enclosing'

function valueUse(node: Node) {
  const parent = node.parent
  if (node.name === 'VariableName') return parent?.name !== 'TypeofType'
  if (node.name === 'PropertyDefinition') return parent?.name === 'Property' && !node.nextSibling && !node.prevSibling
  if (node.name !== 'JSXIdentifier') return false
  if (parent?.name === 'JSXMemberExpression') return parent.from === node.from
  return parent?.name === 'JSXOpenTag' || parent?.name === 'JSXSelfClosingTag'
}

export function contextReferences(doc: Text, block: Enclosing, bindings: Bindings) {
  const { fn, declaration, start, end } = block
  const imports: NonNullable<BlockContext['imports']> = []
  const supports = new Map<number, { node: Node, name: string }>()
  let partial = false
  let rangesPartial = false
  function record(node: Node, name: string) {
    if (supports.has(node.from)) return
    if (supports.size >= 16) rangesPartial = true
    else supports.set(node.from, { node, name })
  }

  if (bindings.unsafe || bindings.partial || !bindings.hasBindings) return { imports, supports, partial, rangesPartial }
  const seen = new Set<string>()
  const scan = declaration.cursor()
  let descend = true
  let visited = 0
  while (scan.next(descend) && scan.from < end) {
    if (++visited > 25000) {
      partial = rangesPartial = true
      break
    }
    const node = scan.node
    const active = node.from === fn.from && node.to === fn.to
    descend = node.to > start && (active || !isFunction(node)) &&
      node.name !== 'ClassDeclaration' && node.name !== 'ClassExpression'
    if (!descend || node.from < start || node.to > end) continue
    if (node.name === 'CallExpression') {
      const callee = directCallee(node)
      if (!callee || callee.to - callee.from > 128) continue
      const name = doc.sliceString(callee.from, callee.to)
      if (seen.has('()' + name)) continue
      seen.add('()' + name)
      const target = bindings.resolve(callee)?.target
      if (target && target.from !== fn.from) record(target, name)
      continue
    }
    const type = node.name === 'TypeName'
    if (type && node.parent?.name === 'IndexedType' && node.parent.from !== node.from) continue
    if ((!type && !valueUse(node)) || node.to - node.from > 128) continue
    const name = doc.sliceString(node.from, node.to)
    if (node.name === 'JSXIdentifier' && node.parent?.name !== 'JSXMemberExpression' && !/^[A-Z]/.test(name)) continue
    const key = type ? ':' + name : name
    if (seen.has(key)) continue
    seen.add(key)
    const binding = bindings.resolve(node)
    if (!binding?.imported || binding.imported.parent?.name !== 'Script') continue
    const { imported, local } = binding
    if (!type && typeImport(imported, local)) continue
    record(imported, name)
    if (type) continue
    const row = peekReference(doc, imported, local)
    if (!row) continue
    if (imports.length === 32) partial = true
    else imports.push(row)
  }
  return { imports, supports, partial, rangesPartial }
}
