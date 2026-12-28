import { blockContext, type BlockContext } from './blockContext'
import { contextBindings } from './contextBindings'
import { describe, initializer } from './enclosing'
import { exportDeclaration } from './exports'
import { maxReferenceLength, safeTree } from './functionReferences'
import { pythonContext, pythonNavigation } from './pythonContext'
import { rustContext } from './rustContext'

type Explanation = Pick<BlockContext, 'summary' | 'insights' | 'partial'>
type Resolved = NonNullable<ReturnType<typeof exportDeclaration>>

function javascriptContext({ doc, tree, node }: Resolved) {
  const variable = node.getChild('VariableDeclaration')
  if (variable && !variable.getChild('const')) return
  const fn = node.getChild('FunctionDeclaration') ?? initializer((variable ?? node).getChild('Expression'))
  if (!fn || fn.getChild('Star')) return
  const block = describe(fn)
  if (!block || block.declaration.from !== node.from || block.declaration.to !== node.to) return
  const bindings = contextBindings(doc, tree)
  if (bindings.invalid || bindings.partial || bindings.unsafe) return
  if (block.name?.name === 'VariableDefinition' && bindings.resolve(block.name)?.target?.from !== fn.from) return
  return blockContext(doc, block, bindings, 0)
}

export function importInsights(text: string, relativePath: string, imported: string): Explanation | null {
  if (typeof text !== 'string' || text.length > maxReferenceLength || /[\uD800-\uDFFF]/u.test(text)) return null
  const resolved = exportDeclaration(text, relativePath, imported)
  if (!resolved || !safeTree(resolved.doc, resolved.tree)) return null
  const { doc, tree, node } = resolved
  let block
  if (node.name === 'ExportDeclaration') block = javascriptContext(resolved)
  else if (node.name === 'FunctionDefinition') {
    block = pythonContext(doc, node, 0, tree, false, pythonNavigation(doc, tree, relativePath))
  } else if (node.name === 'FunctionItem') block = rustContext(doc, node, 0, tree)
  if (!block || (!block.summary && !block.insights?.length)) return null
  const { summary, insights, partial } = block
  return { ...(summary && { summary }), ...(insights && { insights }), partial }
}
