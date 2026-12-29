import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'
import { simpleName } from './insightSyntax'

export function defaultExpression(doc: Text, expression: Node | null | undefined) {
  while (expression?.name === 'ParenthesizedExpression') expression = expression.getChild('Expression')
  if (!expression || !['BinaryExpression', 'UnaryExpression'].includes(expression.name)) return
  if (expression.to - expression.from > 56) return
  const cursor = expression.cursor()
  while (cursor.next() && cursor.from < expression.to) {
    if (cursor.name !== 'LogicOp') continue
    const token = doc.sliceString(cursor.from, cursor.to)
    if (token === '??' || token === '||') return expression
  }
}

export function defaultSummary(doc: Text, expression: Node) {
  if (expression.name !== 'BinaryExpression') return
  const op = expression.getChild('LogicOp')
  if (!op) return
  const token = doc.sliceString(op.from, op.to)
  if (token !== '??' && token !== '||') return
  const left = op.prevSibling
  const right = op.nextSibling
  if (left?.name !== 'VariableName' || left.prevSibling || right?.name !== 'VariableName' || right.nextSibling) return
  const value = simpleName(doc, left)
  const fallback = simpleName(doc, right)
  if (!value || !fallback || value === fallback) return
  const line = doc.lineAt(op.from).number
  const nullish = token === '??'
  const condition = nullish ? 'null or undefined' : 'falsy'
  const text = 'Returns ' + fallback + ' if ' + value + ' is ' + condition + ', otherwise ' + value + '.'
  if (text.length > 120) return
  const insight = nullish
    ? { line, kind: 'strength' as const, text: 'The ?? operator keeps 0 and false.' }
    : { line, kind: 'tradeoff' as const, text: 'With ||, both 0 and false trigger the fallback.' }
  return { summary: { line, text }, insight }
}
