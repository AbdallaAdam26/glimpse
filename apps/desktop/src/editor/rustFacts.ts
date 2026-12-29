import { locatedFact, type CallTarget } from './callSite'
import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { Node } from './enclosing'

type Kind = BlockContext['facts'][number]['kind']
const skipped = new Set(['ClosureExpression', 'AsyncBlock', 'ConstBlock', 'MacroInvocation', 'MacroDefinition', 'Attribute'])

export function nestedRustScope(node: Node) {
  return node.name.endsWith('Item') || skipped.has(node.name)
}

export function guardEnd(node: Node) {
  const branch = node.getChild('Block')
  if (!branch || branch.nextSibling || node.parent?.name !== 'ExpressionStatement') return
  let statement = branch.firstChild?.nextSibling
  while (statement?.name.endsWith('Comment')) statement = statement.nextSibling
  if (statement?.name !== 'ExpressionStatement' || statement.firstChild?.name !== 'ReturnExpression') return
  let after = statement.nextSibling
  while (after?.name.endsWith('Comment')) after = after.nextSibling
  if (after?.name === '}') return branch.from
}

export function rustFacts(doc: Text, body: Node, asyncFn: boolean, targets?: ReadonlyMap<number, CallTarget>) {
  const ranges: { kind: Kind, from: number, to: number }[] = []
  const walkthrough: Node[] = []
  let partial = false
  let invalid = false
  function add(kind: Kind, from: number, to: number) {
    if (ranges.length >= 32) partial = true
    else ranges.push({ kind, from, to })
  }

  body.cursor().iterate(ref => {
    const node = ref.node
    if (nestedRustScope(node)) {
      for (const range of ranges) {
        if (range.to <= node.from) continue
        range.to = range.kind === 'return' ? range.from + 6 : range.from
        partial = true
      }
      return false
    }
    switch (node.name) {
      case 'ForExpression':
      case 'WhileExpression':
      case 'LoopExpression':
      case 'TryExpression':
      case 'MatchArm':
        if (walkthrough.length < 32) walkthrough.push(node)
        break
      case 'IfExpression': {
        const end = guardEnd(node)
        if (end) add('guard', node.from, end)
        break
      }
      case 'ReturnExpression':
        add('return', node.from, node.to)
        break
      case 'CallExpression': {
        const callee = node.firstChild
        const base = callee?.name === 'GenericFunction' ? callee.firstChild : callee
        if (base?.name === 'Identifier') add('call', base.from, base.to)
        break
      }
      case 'await': {
        if (node.parent?.name !== 'AwaitExpression') break
        if (!asyncFn) invalid = true
        const dot = doc.sliceString(node.from - 1, node.from) === '.'
        add('await', dot ? node.from - 1 : node.from, node.to)
      }
    }
  })
  if (invalid) return null
  const facts = ranges.filter(r => r.to > r.from).map(({ kind, from, to }) => {
    if (to - from > 100) partial = true
    const label = doc.sliceString(from, Math.min(to, from + 100)).replace(/[\uD800-\uDBFF]$/, '').trim()
    const target = kind === 'call' ? targets?.get(from) : undefined
    return locatedFact({ kind, label, line: doc.lineAt(from).number, ...(target && { targetLine: target.line }) }, from, to, target?.offset)
  })
  return { facts, partial, walkthrough }
}
