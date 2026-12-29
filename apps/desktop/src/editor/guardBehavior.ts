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

function explanation(doc: Text, test: Node) {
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
    if (property && name) return name + ' lacks the ' + property + ' property'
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
      return mismatch.name + ' is falsy or its type is not object'
    }
    return
  }
  const mismatch = typeMismatch(doc, test)
  if (mismatch && ['number', 'boolean', 'string'].includes(mismatch.type)) {
    return mismatch.name + ' is not a ' + mismatch.type
  }
}

export function guardBehavior(doc: Text, statement: Node, literal: string) {
  const test = statement.getChild('ParenthesizedExpression')?.getChild('Expression')
  const condition = test && explanation(doc, test)
  if (!condition) return
  const text = 'Returns ' + literal + ' if ' + condition + '.'
  if (text.length <= 120) return { text, line: doc.lineAt(statement.from).number }
}
