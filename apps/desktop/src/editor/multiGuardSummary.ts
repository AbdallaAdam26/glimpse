import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'
import { simpleBranch } from './conditionalSummary'
import { bindingFlow } from './bindingFlow'
import { numericGuardSummary } from './numericGuardSummary'
import { guardBehavior, type GuardCheck } from './guardBehavior'
import { simpleName } from './insightSyntax'

const literals = new Set(['BooleanLiteral', 'null', 'Number', 'String'])
const counts = ['', '', 'two', 'three', 'four']

function atom(node: Node) {
  return node.name === 'VariableName' || literals.has(node.name)
}

function predicate(doc: Text, node: Node, depth = 0): 'test' | 'literal' | undefined {
  if (depth > 8 || node.to - node.from > 100) return
  if (node.name === 'VariableName') return 'test'
  if (literals.has(node.name)) return 'literal'
  const first = node.firstChild
  const next = first?.nextSibling
  if (!first || !next) return
  if (node.name === 'ParenthesizedExpression' && next.nextSibling?.name === ')') {
    return predicate(doc, next, depth + 1)
  }
  if (node.name === 'UnaryExpression' && ['!', 'typeof'].includes(doc.sliceString(first.from, first.to))) {
    return predicate(doc, next, depth + 1)
  }
  if (node.name !== 'BinaryExpression') return
  const last = next.nextSibling
  if (!last || last.nextSibling) return
  const left = predicate(doc, first, depth + 1)
  const right = predicate(doc, last, depth + 1)
  if (!left || !right) return
  if (next.name === 'LogicOp') return left === 'test' && right === 'test' ? 'test' : undefined
  if (next.name === 'in') return right === 'test' ? 'test' : undefined
  if (next.name === 'CompareOp' && (left === 'test' || right === 'test')) return 'test'
}

function shortLiteral(doc: Text, value: Node) {
  if (!literals.has(value.name) || value.to - value.from > 20) return
  const text = doc.sliceString(value.from, value.to)
  if (value.name !== 'String' || /^['"][\p{L}\p{N} _-]*['"]$/u.test(text)) return text
}

function binding(doc: Text, node: Node) {
  if (!node.getChild('const') || !node.getChild('VariableDefinition') || node.getChild(',')) return false
  const value = node.getChild('Expression')
  if (!value || value.to - value.from > 100) return false
  if (atom(value) || simpleName(doc, value)) return true
  if (value.name !== 'CallExpression' || !simpleName(doc, value.firstChild)) return false
  const args = value.firstChild?.nextSibling
  if (args?.name !== 'ArgList') return false
  for (let arg = args.firstChild; arg; arg = arg.nextSibling) {
    if (!['(', ')', ','].includes(arg.name) && !atom(arg) && !simpleName(doc, arg)) return false
  }
  return true
}

function guardLiteral(doc: Text, statement: Node) {
  if (statement.name !== 'IfStatement' || statement.getChild('else')) return
  const test = statement.getChild('ParenthesizedExpression')
  if (!test || predicate(doc, test) !== 'test') return
  let exit = statement.getChild('Statement')
  if (exit?.name === 'Block') {
    const children = exit.getChildren('Statement')
    if (children.length !== 1) return
    exit = children[0]
  }
  if (exit?.name !== 'ReturnStatement') return
  const value = exit.getChild('Expression')
  return value && shortLiteral(doc, value)
}

export function singleGuardCall(doc: Text, statements: Node[]) {
  if (statements.length !== 3) return false
  const [setup, guard, last] = statements
  if (setup.name !== 'VariableDeclaration' || !binding(doc, setup) || !guardLiteral(doc, guard) ||
      last.name !== 'ReturnStatement') return false
  const call = last.getChild('Expression')
  return call?.name === 'CallExpression' && !!simpleBranch(doc, call)
}

export function multiGuardSummary(doc: Text, fn: Node, statements: Node[]) {
  const last = statements.at(-1)
  if (statements.length > 9 || last?.name !== 'ReturnStatement') return
  let result = last.getChild('Expression')
  if (result?.name === 'ParenthesizedExpression') result = result.getChild('Expression')
  if (result?.name !== 'BinaryExpression' || result.to - result.from > 56) return
  const left = result.firstChild
  const op = left?.nextSibling
  const right = op?.nextSibling
  if (!left || op?.name !== 'CompareOp' || !right || right.nextSibling) return
  if (![left, right].every(side => side.name === 'VariableName' || shortLiteral(doc, side))) return
  const expression = doc.sliceString(result.from, result.to)
  if (/[\r\n\u2028\u2029]/.test(expression)) return

  let literal, line
  const behaviors: { text: string, line: number }[] = []
  const checks: GuardCheck[] = []
  let guards = 0
  for (const statement of statements.slice(0, -1)) {
    if (statement.name === 'VariableDeclaration' && binding(doc, statement)) continue
    const value = guardLiteral(doc, statement)
    if (!value || guards === 4 || literal && literal !== value) return
    const evidence = guardBehavior(doc, statement, value)
    if (evidence) {
      checks.push(evidence.check)
      if (!behaviors.some(row => row.text === evidence.behavior.text)) behaviors.push(evidence.behavior)
    }
    guards++
    literal = value
    line ??= doc.lineAt(statement.from).number
  }
  if (guards < 2 || !line) return
  const text = 'Returns ' + literal + ' if any of ' + counts[guards] + ' guards match and otherwise returns ' + expression + '.'
  if (text.length > 120) return
  behaviors.push({ text: 'Returns ' + expression + '.', line: doc.lineAt(result.from).number })
  const branchFlow = bindingFlow(doc, fn, statements)
  const detail = branchFlow && guards === 3 && literal === 'false' && !fn.getChild('async')
    ? numericGuardSummary(doc, statements, checks, result) : undefined
  return { summary: { text: detail ?? text, line }, behaviors, branchFlow }
}
