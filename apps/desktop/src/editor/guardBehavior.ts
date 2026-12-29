import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'
import { simpleName } from './insightSyntax'

function quotedName(doc: Text, node: Node) {
  if (node.name !== 'String' || node.to - node.from > 50) return
  return /^(['"])([A-Za-z_$][\w$]*)\1$/.exec(doc.sliceString(node.from, node.to))?.[2]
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
  if (test.name === 'BinaryExpression' && first.name === 'UnaryExpression' && first.firstChild?.name === 'typeof' &&
      next.name === 'CompareOp' && doc.sliceString(next.from, next.to) === '!==') {
    const target = first.firstChild.nextSibling
    const right = next.nextSibling
    if (target?.name !== 'VariableName' || !right) return
    const name = simpleName(doc, target)
    const type = quotedName(doc, right)
    if (name && type && ['number', 'boolean', 'string'].includes(type)) return name + ' is not a ' + type
  }
}

export function guardBehavior(doc: Text, statement: Node, literal: string) {
  const test = statement.getChild('ParenthesizedExpression')?.getChild('Expression')
  const condition = test && explanation(doc, test)
  if (!condition) return
  const text = 'Returns ' + literal + ' if ' + condition + '.'
  if (text.length <= 120) return { text, line: doc.lineAt(statement.from).number }
}
