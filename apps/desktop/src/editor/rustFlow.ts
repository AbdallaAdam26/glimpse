import type { Text } from '@codemirror/state'
import { flowPosition, type BranchFlow } from './branchFlow'
import { rustMatch } from './rustMatch'
import type { Node } from './enclosing'

const simple = new Set([
  'Identifier', 'FieldIdentifier', 'ScopeIdentifier', 'ScopedIdentifier', 'self', '::',
  'Boolean', 'Integer', 'Float', 'String', 'RawString', 'Char', 'Escape',
  'UnaryExpression', 'BinaryExpression', 'CompareOp', 'LogicOp', 'ArithOp', '!',
  'FieldExpression', 'ReferenceExpression', '&', 'ParenthesizedExpression',
  'CallExpression', 'ArgList', '(', ')', ',', 'UnitExpression', 'TupleExpression',
])

function expression(node: Node) {
  if (node.to - node.from > 100) return false
  const cursor = node.cursor()
  let count = 0
  do {
    if (++count > 48 || !simple.has(cursor.name)) return false
    if (cursor.name === 'CompareOp' && cursor.node.parent?.firstChild?.getChild('CompareOp')) return false
  } while (cursor.next() && cursor.from < node.to)
  return true
}

function label(doc: Text, node: Node) {
  if (node.to - node.from > 100) return
  const source = doc.sliceString(node.from, node.to)
  if (source && !/[\n\r\u2028\u2029\0\uD800-\uDFFF]/u.test(source)) return source
}

function statements(body: Node) {
  const items: Node[] = []
  for (let item = body.firstChild?.nextSibling; item && item.name !== '}'; item = item.nextSibling) {
    if (item.name.endsWith('Comment')) continue
    if (item.name !== 'ExpressionStatement' || items.length >= 5) return
    items.push(item)
  }
  return items
}

function exit(doc: Text, item: Node, allowTail: boolean): BranchFlow['fallback'] | undefined {
  const head = item.firstChild
  if (!head) return
  if (head.name === 'ReturnExpression') {
    const value = head.firstChild?.nextSibling
    if (value && (value.nextSibling || !expression(value))) return
    if (head.nextSibling && (head.nextSibling.name !== ';' || head.nextSibling.nextSibling)) return
  } else if (!allowTail || head.nextSibling || !expression(head)) return
  const text = label(doc, item)
  if (text) return { kind: 'return', label: text, ...flowPosition(doc, item) }
}

export function rustFlow(doc: Text, body: Node, rangesPartial = false): BranchFlow | undefined {
  if (body.to - body.from > 4096) return
  const items = statements(body)
  if (!items?.length) return
  if (items.length === 1) {
    if (rangesPartial) return
    return rustMatch(doc, items[0], node => expression(node) ? label(doc, node) : undefined)
  }
  const guards: BranchFlow['guards'] = []
  for (const item of items.slice(0, -1)) {
    const branch = item.firstChild
    if (branch?.name !== 'IfExpression' || branch.nextSibling) return
    const test = branch.firstChild?.nextSibling
    const block = test?.nextSibling
    if (!test || block?.name !== 'Block' || block.nextSibling || !expression(test)) return
    const line = doc.lineAt(branch.from)
    if (test.to > line.to) return
    const condition = label(doc, test)
    const inner = statements(block)
    if (!condition || inner?.length !== 1) return
    const result = exit(doc, inner[0], false)
    if (!result) return
    guards.push({ condition, ...flowPosition(doc, branch, test), exit: result })
  }
  const fallback = exit(doc, items[items.length - 1], true)
  if (fallback) return { guards, fallback }
}
