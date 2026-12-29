import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'
import { simpleName } from './insightSyntax'

function quotedName(doc: Text, node: Node) {
  if (node.name !== 'String' || node.to - node.from > 50) return
  return /^(['"])([A-Za-z_$][\w$]*)\1$/.exec(doc.sliceString(node.from, node.to))?.[2]
}

function typeMismatch(doc: Text, test: Node) {
  const left = test.firstChild
  const op = left?.nextSibling
  const right = op?.nextSibling
  if (test.name !== 'BinaryExpression' || left?.name !== 'UnaryExpression' || left.firstChild?.name !== 'typeof' ||
      op?.name !== 'CompareOp' || doc.sliceString(op.from, op.to) !== '!==' || !right || right.nextSibling) return
  const target = left.firstChild.nextSibling
  if (target?.name !== 'VariableName' || target.nextSibling) return
  const name = simpleName(doc, target)
  const type = quotedName(doc, right)
  if (name && type) return { name, type }
}

function guardCheck(doc: Text, test: Node) {
  const first = test.firstChild
  const next = first?.nextSibling
  if (!first || !next) return
  if (test.name === 'UnaryExpression' && doc.sliceString(first.from, first.to) === '!' &&
      next.name === 'ParenthesizedExpression') {
    const binary = next.getChild('Expression')
    const key = binary?.firstChild
    const op = key?.nextSibling
    const target = op?.nextSibling
    if (binary?.name !== 'BinaryExpression' || !key || op?.name !== 'in' || target?.name !== 'VariableName') return
    const property = quotedName(doc, key)
    const name = simpleName(doc, target)
    if (property && name) return { kind: 'property' as const, name, property }
  }
  if (test.name !== 'BinaryExpression') return
  if (next.name === 'LogicOp' && doc.sliceString(next.from, next.to) === '||') {
    const negation = first.firstChild
    const target = negation?.nextSibling
    const right = next.nextSibling
    if (first.name !== 'UnaryExpression' || !negation || doc.sliceString(negation.from, negation.to) !== '!' ||
        target?.name !== 'VariableName' || target.nextSibling || !right || right.nextSibling) return
    const mismatch = typeMismatch(doc, right)
    if (mismatch?.type === 'object' && mismatch.name === simpleName(doc, target)) {
      return { kind: 'object' as const, name: mismatch.name }
    }
    return
  }
  const mismatch = typeMismatch(doc, test)
  if (mismatch && ['number', 'boolean', 'string'].includes(mismatch.type)) {
    return { kind: 'type' as const, ...mismatch }
  }
}

export type GuardCheck = NonNullable<ReturnType<typeof guardCheck>>

export function guardBehavior(doc: Text, statement: Node, literal: string) {
  const test = statement.getChild('ParenthesizedExpression')?.getChild('Expression')
  const check = test && guardCheck(doc, test)
  if (!check) return
  const condition = check.kind === 'property' ? check.name + ' lacks the ' + check.property + ' property'
    : check.kind === 'object' ? check.name + ' is falsy or its type is not object'
    : check.name + ' is not a ' + check.type
  const text = 'Returns ' + literal + ' if ' + condition + '.'
  if (text.length <= 120) return { check, behavior: { text, line: doc.lineAt(statement.from).number } }
}
