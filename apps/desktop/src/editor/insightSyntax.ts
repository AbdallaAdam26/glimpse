import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'

export function simpleName(doc: Text, node: Node | null) {
  if (!node || node.to - node.from > 48) return
  if (node.name !== 'VariableName' && node.name !== 'MemberExpression') return
  const text = doc.sliceString(node.from, node.to)
  if (/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(text)) return text
}

export function simpleValue(doc: Text, node: Node) {
  if (node.to - node.from > 48) return
  if (['Number', 'BooleanLiteral', 'null', 'String'].includes(node.name)) {
    return doc.sliceString(node.from, node.to)
  }
  return simpleName(doc, node)
}

export function exitText(doc: Text, statement: Node) {
  const expression = statement.getChild('Expression')
  if (!expression) return statement.name === 'ReturnStatement' ? 'Returns without a value' : undefined
  if (statement.name === 'ThrowStatement') {
    if (expression.name === 'NewExpression') {
      const type = simpleName(doc, expression.firstChild?.nextSibling ?? null)
      if (type) return 'Throws ' + (/^[AEIOU]/.test(type) ? 'an ' : 'a ') + type
    }
    const thrown = simpleValue(doc, expression)
    if (thrown) return 'Throws ' + thrown
  } else {
    return resultText(doc, expression)
  }
}

export function resultText(doc: Text, expression: Node) {
  const result = simpleValue(doc, expression)
  if (result) return 'Returns ' + result
  const call = operation(doc, expression)
  if (call) return 'Returns the result of ' + call.name
}

export function operation(doc: Text, expression: Node | null) {
  if (!expression) return
  const awaited = expression.name === 'AwaitExpression'
  const call = awaited ? expression.getChild('Expression') : expression
  if (call?.name !== 'CallExpression' || call.getChild('?.')) return
  const name = simpleName(doc, call.firstChild)
  if (name && name !== 'JSON.parse') return { name, awaited, node: expression }
}

export function guardTest(doc: Text, statement: Node) {
  const condition = statement.getChild('ParenthesizedExpression')?.getChild('Expression')
  return condition && conditionText(doc, condition)
}

export function conditionText(doc: Text, condition: Node) {
  if (condition.to - condition.from > 48) return
  const text = doc.sliceString(condition.from, condition.to)
  const negated = condition.name === 'UnaryExpression' && text.startsWith('!')
  const name = simpleName(doc, negated ? condition.getChild('Expression') : condition)
  let test
  if (name) test = name + (negated ? ' is falsy' : ' is truthy')
  else if (condition.name === 'BinaryExpression' && /^[\w$.]+\s*(?:===|!==|==|!=|<=?|>=?)\s*[\w$.]+$/.test(text)) test = text
  return test
}

export function guardExit(doc: Text, statement: Node) {
  if (statement.name !== 'IfStatement' || statement.getChild('else')) return
  const test = guardTest(doc, statement)
  if (!test) return
  let branch = statement.getChild('Statement')
  if (branch?.name === 'Block') {
    const statements = branch.getChildren('Statement')
    if (statements.length !== 1) return
    branch = statements[0]
  }
  if (branch?.name !== 'ReturnStatement' && branch?.name !== 'ThrowStatement') return
  const action = exitText(doc, branch)
  if (action) return { text: action + ' when ' + test + '.', returns: branch.name === 'ReturnStatement' }
}
