import type { Text } from '@codemirror/state'
import { conditionalFlow } from './branchFlow'
import type { Node } from './enclosing'
import { namedCondition } from './pythonGuardNotes'

function unwrap(node: Node) {
  while (node.name === 'ParenthesizedExpression') {
    const inner = node.firstChild?.nextSibling
    if (!inner || inner.nextSibling?.name !== ')') break
    node = inner
  }
  return node
}

function named(doc: Text, node: Node) {
  return (node.name === 'VariableName' || node.name === 'MemberExpression') &&
    !!namedCondition(doc.sliceString(node.from, node.to))
}

function atom(doc: Text, node: Node) {
  if (node.name === 'String') return /^['"][\p{L}\p{N} _-]*['"]$/u.test(doc.sliceString(node.from, node.to))
  return ['Number', 'Boolean', 'None'].includes(node.name) || named(doc, node)
}

export function pythonBranch(doc: Text, node: Node) {
  if (node.name !== 'CallExpression') return atom(doc, node)
  const target = node.firstChild
  const args = target?.nextSibling
  if (!target || !named(doc, target) || args?.name !== 'ArgList') return false
  let expectValue = true
  for (let arg = args.firstChild?.nextSibling; arg; arg = arg.nextSibling) {
    if (arg.name === ')') return true
    if (expectValue ? !atom(doc, arg) : arg.name !== ',') return false
    expectValue = !expectValue
  }
  return false
}

function condition(doc: Text, node: Node) {
  const text = doc.sliceString(node.from, node.to)
  if (node.name === 'BinaryExpression') {
    const left = node.firstChild
    const op = left?.nextSibling
    const right = node.lastChild
    if (!left || !op || !right || !atom(doc, left) || !atom(doc, right)) return
    if (op.name === 'CompareOp' || op.name === 'is') return text
  }
  if (node.name === 'UnaryExpression' && node.firstChild?.name === 'not' && node.lastChild) {
    const operand = unwrap(node.lastChild)
    if (named(doc, operand)) return doc.sliceString(operand.from, operand.to) + ' is falsy'
  }
  if (named(doc, node)) return namedCondition(text)
}

export function pythonConditional(doc: Text, statement: Node) {
  const value = statement.firstChild?.nextSibling
  if (!value || value.nextSibling || statement.to - statement.from > 100) return
  const expression = unwrap(value)
  if (expression.name !== 'ConditionalExpression' || /[\r\n\u2028\u2029]/.test(doc.sliceString(statement.from, statement.to))) return
  const yes = expression.firstChild
  const test = yes?.nextSibling?.nextSibling
  const no = test?.nextSibling?.nextSibling
  if (!yes || !test || !no || no.nextSibling || yes.nextSibling?.name !== 'if' || test.nextSibling?.name !== 'else') return
  if ([yes, test, no].some(node => node.to - node.from > 48)) return
  const predicate = condition(doc, unwrap(test))
  if (!predicate || !pythonBranch(doc, unwrap(yes)) || !pythonBranch(doc, unwrap(no))) return
  const branchFlow = conditionalFlow(doc, test, yes, no)
  const text = 'Returns ' + branchFlow.guards[0].exit.label + ' when ' + predicate + ' and ' + branchFlow.fallback.label + ' otherwise.'
  if (text.length > 120) return
  return { branchFlow, summary: { text, line: doc.lineAt(statement.from).number } }
}
