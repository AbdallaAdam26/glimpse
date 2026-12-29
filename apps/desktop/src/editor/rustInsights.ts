import { timedCall } from './loopTiming'
import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { Node } from './enclosing'
import { earlyReturn, operation } from './rustOperations'
import { rustReturnSummary } from './rustReturnSummary'

type Insights = NonNullable<BlockContext['insights']>

function loopTiming(doc: Text, statement: Node) {
  const loop = statement.firstChild
  if (statement.name !== 'ExpressionStatement' || loop?.name !== 'ForExpression' ||
      loop.to - loop.from > 512 || loop.firstChild?.name !== 'for') return
  const binding = loop.firstChild.nextSibling
  const separator = binding?.nextSibling
  const iterable = separator?.nextSibling
  const block = iterable?.nextSibling
  if (binding?.name !== 'BoundIdentifier' || separator?.name !== 'in' || iterable?.name !== 'Identifier' ||
      block?.name !== 'Block' || block.nextSibling) return
  const inner = block.firstChild?.nextSibling
  const value = inner?.firstChild
  if (inner?.name !== 'ExpressionStatement' || inner.nextSibling?.name !== '}' ||
      value?.name !== 'AwaitExpression' || value.nextSibling?.name !== ';') return
  const call = value.firstChild
  const keyword = call?.nextSibling
  if (call && keyword && !keyword.nextSibling) return timedCall(doc, binding, iterable, keyword, call, 'Identifier')
}

export function rustInsights(doc: Text, body: Node, allowLoop: boolean) {
  if (body.to - body.from > 8192) return
  const statements: Node[] = []
  for (let node = body.firstChild?.nextSibling; node && node.name !== '}'; node = node.nextSibling) {
    if (node.name.endsWith('Comment')) continue
    if (statements.length >= 64 || node.name === 'AttributeItem' || node.firstChild?.name === 'Attribute') return
    statements.push(node)
  }
  const insights: Insights = []
  function add(kind: Insights[number]['kind'], text: string, pos: number) {
    insights.push({ kind, text, line: doc.lineAt(pos).number })
  }

  const next = statements[1]
  const condition = next && ['LetDeclaration', 'ExpressionStatement'].includes(next.name) && earlyReturn(doc, statements[0])
  if (condition) {
    add('behavior', 'Returns early if ' + condition + '.', statements[0].from)
    const call = operation(doc, next)?.direct
    if (call) add('strength', 'The early return skips the later call to ' + doc.sliceString(call.from, call.to) + '.', call.from)
  }

  const methods = new Map<string, { text: string, from: number }>()
  let previous, pair, propagation
  for (const statement of statements) {
    const current = operation(doc, statement)
    if (previous && current?.awaited) pair ??= { first: previous, second: current.awaited }
    previous = current?.awaited
    propagation ??= current?.propagation
    const method = current?.method
    if (method && !methods.has(method.name)) methods.set(method.name, method)
    if (statement.firstChild?.name === 'ReturnExpression') break
  }
  if (pair) {
    add('behavior', 'Awaits two operations in sequence.', pair.first.from)
    add('tradeoff', 'The second await follows the first, so time spent waiting can add up.', pair.second.from)
  }
  if (propagation) {
    add('behavior', 'Uses ? after ' + propagation.source + ' to propagate an early exit.', propagation.question)
  }
  for (const method of methods.values()) add('behavior', method.text, method.from)
  const first = insights[0]
  const timing = allowLoop && statements.length && loopTiming(doc, statements[0])
  if (timing) insights.push(...timing)
  if (first) return { summary: { text: first.text, line: first.line }, insights }
  if (timing) return { insights }
  const summary = statements.length === 1 && rustReturnSummary(doc, statements[0])
  if (summary) return { summary }
}
