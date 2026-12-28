import type { Text } from '@codemirror/state'
import { conditionalFlow } from './branchFlow'
import type { Node } from './enclosing'
import { conditionText, simpleName, simpleValue } from './insightSyntax'

function unwrap(node: Node) {
  while (node.name === 'ParenthesizedExpression') {
    const inner = node.getChild('Expression')
    if (!inner) break
    node = inner
  }
  return node
}

function atom(doc: Text, node: Node) {
  const value = simpleValue(doc, node)
  if (value && (node.name !== 'String' || /^['"][\p{L}\p{N} _-]*['"]$/u.test(value))) return value
}

export function simpleBranch(doc: Text, node: Node) {
  if (node.name !== 'CallExpression') return atom(doc, node)
  const name = simpleName(doc, node.firstChild)
  const args = node.getChild('ArgList')
  if (!name || !args || node.getChild('?.') || node.to - node.from > 48) return
  const values: string[] = []
  let expectValue = true
  for (let arg = args.firstChild?.nextSibling; arg; arg = arg.nextSibling) {
    if (arg.name === ')') return name + '(' + values.join(', ') + ')'
    if (expectValue) {
      const value = atom(doc, arg)
      if (!value) return
      values.push(value)
    } else if (arg.name !== ',') return
    expectValue = !expectValue
  }
}

export function conditionalSummary(doc: Text, expression: Node, statement?: Node) {
  const node = unwrap(expression)
  if (node.name !== 'ConditionalExpression') return
  const [test, yes, no] = node.getChildren('Expression')
  if (!test || !yes || !no) return
  const condition = conditionText(doc, unwrap(test))
  const left = simpleBranch(doc, unwrap(yes))
  const right = simpleBranch(doc, unwrap(no))
  if (!condition || !left || !right) return
  const text = 'Returns ' + left + ' when ' + condition + ' and ' + right + ' otherwise.'
  if (text.length > 120 || /[\r\n\u2028\u2029]/.test(text)) return
  return {
    summary: { text, line: doc.lineAt(statement?.from ?? node.from).number },
    branchFlow: conditionalFlow(doc, test, yes, no),
  }
}
