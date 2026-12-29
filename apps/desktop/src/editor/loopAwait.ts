import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'
import { simpleName } from './insightSyntax'

export function loopAwait(doc: Text, fn: Node, loop: Node) {
  if (loop.name !== 'ForStatement' || loop.to - loop.from > 512 ||
      !fn.getChild('async') || fn.getChild('Star') || loop.getChild('await')) return
  const spec = loop.getChild('ForOfSpec')
  const declaration = spec?.firstChild?.nextSibling
  if (declaration?.name !== 'const' && declaration?.name !== 'let') return
  const binding = declaration.nextSibling
  const of = binding?.nextSibling
  const iterable = of?.nextSibling
  if (binding?.name !== 'VariableDefinition' || of?.name !== 'of' || iterable?.name !== 'VariableName' ||
      iterable.nextSibling?.name !== ')') return

  let statement = loop.getChild('Statement')
  if (statement?.name === 'Block') {
    const statements = statement.getChildren('Statement')
    if (statements.length !== 1) return
    statement = statements[0]
  }
  if (statement?.name !== 'ExpressionStatement') return
  const awaited = statement.getChild('Expression')
  if (awaited?.name !== 'AwaitExpression') return
  const call = awaited.getChild('Expression')
  const callee = call?.firstChild
  if (call?.name !== 'CallExpression' || callee?.name !== 'VariableName' || call.getChild('?.')) return
  const arg = call.getChild('ArgList')?.firstChild?.nextSibling
  if (arg?.name !== 'VariableName' || arg.nextSibling?.name !== ')') return
  const name = simpleName(doc, callee)
  const item = simpleName(doc, arg)
  if (!name || !item || item !== doc.sliceString(binding.from, binding.to) ||
      item === doc.sliceString(iterable.from, iterable.to)) return
  return { awaited, expression: name + '(' + item + ')' }
}
