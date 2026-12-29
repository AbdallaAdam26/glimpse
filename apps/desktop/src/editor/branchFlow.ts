import type { Text } from '@codemirror/state'
import { switchFlow } from './switchFlow'
import { isFunction, type Enclosing, type Node } from './enclosing'

type Step = { label: string; line: number; column?: number }
type Exit = Step & { kind: 'return' | 'throw' }
export type BranchFlow = {
  form?: 'conditional' | 'switch' | 'match' | 'pythonMatch' | 'jsonParse'
  subject?: string
  guards: Array<{ condition: string; line: number; column?: number; before?: Step[]; exit: Exit }>
  fallback: Exit
}

export function flowPosition(doc: Text, node: Node, condition = node) {
  const line = doc.lineAt(node.from)
  if (line.length <= 160) return { line: line.number }
  const from = condition.from < line.to ? condition.from : node.from
  return { line: line.number, column: from - line.from }
}

export function conditionalFlow(doc: Text, test: Node, yes: Node, no: Node): BranchFlow {
  const source = (node: Node) => doc.sliceString(node.from, node.to)
  const result = (node: Node): Exit => ({ kind: 'return', label: source(node), ...flowPosition(doc, node) })
  return {
    form: 'conditional',
    guards: [{ condition: source(test), ...flowPosition(doc, test), exit: result(yes) }],
    fallback: result(no),
  }
}

const unsupported = new Set([
  'ConditionalExpression', 'SequenceExpression', 'AssignmentExpression', 'PostfixExpression',
  'ClassExpression', 'AwaitExpression', 'YieldExpression', 'DynamicImport', 'delete',
])

function simple(doc: Text, node: Node) {
  if (node.to - node.from > 100) return false
  const cursor = node.cursor()
  let count = 0
  do {
    if (++count > 48 || cursor.type.isError || unsupported.has(cursor.name) || isFunction(cursor.node)) return false
    if (cursor.name === 'UnaryExpression' && ['++', '--'].includes(doc.sliceString(cursor.from, cursor.from + 2))) return false
  } while (cursor.next() && cursor.from < node.to)
  return true
}

function statements(block: Node) {
  const items: Node[] = []
  for (let node = block.firstChild; node; node = node.nextSibling) {
    if (node.name === '{' || node.name === '}' || node.name.endsWith('Comment')) continue
    if (!node.type.is('Statement') || items.length === 5) return
    items.push(node)
  }
  return items
}

export function flowLabel(doc: Text, node: Node) {
  if (!simple(doc, node)) return
  const label = doc.sliceString(node.from, node.to)
  if (label && !/[\n\u2028\u2029]/.test(label)) return label
}

function exit(doc: Text, node: Node): Exit | undefined {
  if (node.name === 'Block') {
    const items = statements(node)
    if (items?.length !== 1) return
    node = items[0]
  }
  if (node.name !== 'ReturnStatement' && node.name !== 'ThrowStatement') return
  const label = flowLabel(doc, node)
  if (!label) return
  const kind = node.name === 'ReturnStatement' ? 'return' : 'throw'
  if (kind === 'throw' && !node.getChild('Expression')) return
  return { kind, label, ...flowPosition(doc, node) }
}

export function jsonParseFlow(doc: Text, subject: string, call: Node, normal: Node, caught: Node): BranchFlow | undefined {
  const condition = flowLabel(doc, call)
  const result = exit(doc, normal)
  const fallback = exit(doc, caught)
  if (!condition || !result || !fallback) return
  return {
    form: 'jsonParse', subject,
    guards: [{ condition, ...flowPosition(doc, call), exit: result }],
    fallback,
  }
}

export function branchFlow(doc: Text, { fn, body }: Enclosing, rangesPartial = false): BranchFlow | undefined {
  if (body.name !== 'Block' || body.to - body.from > 4096 || fn.getChild('Star')) return
  const items = statements(body)
  if (!items?.length) return
  if (!rangesPartial && items.length === 1 && items[0].name === 'SwitchStatement') return switchFlow(doc, items[0], exit)
  return guardFlow(doc, items)
}

export function guardFlow(doc: Text, items: Node[]): BranchFlow | undefined {
  const guards: BranchFlow['guards'] = []
  let current = items.shift()
  while (current?.name === 'IfStatement') {
    if (guards.length === 4) return
    const predicate = current.getChild('ParenthesizedExpression')
    const [yes, no] = current.getChildren('Statement')
    if (!predicate || !yes || !simple(doc, predicate)) return
    const condition = doc.sliceString(predicate.from + 1, predicate.to - 1).trim()
    const result = exit(doc, yes)
    if (!result || !condition || /[\n\u2028\u2029]/.test(condition)) return
    const test = predicate.getChild('Expression')
    guards.push({ condition, ...flowPosition(doc, current, test ?? current), exit: result })
    if (no && no.name !== 'IfStatement') {
      const fallback = exit(doc, no)
      if (fallback && !items.length) return { guards, fallback }
      return
    }
    current = no ?? items.shift()
  }
  if (!guards.length || !current || items.length || current.name === 'Block') return
  const fallback = exit(doc, current)
  if (fallback) return { guards, fallback }
}
