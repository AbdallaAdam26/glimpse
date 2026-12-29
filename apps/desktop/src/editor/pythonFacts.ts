import { locatedFact, type CallTarget } from './callSite'
import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { Node } from './enclosing'

type Fact = BlockContext['facts'][number]
const scopes = new Set(['ClassDefinition', 'FunctionDefinition', 'DecoratedStatement', 'LambdaExpression'])

function guard(node: Node) {
  const branch = node.getChild('Body')
  if (!branch || branch.nextSibling) return
  let first = branch.firstChild?.nextSibling
  while (first?.name === 'Comment') first = first.nextSibling
  if (first?.name === 'ReturnStatement' || first?.name === 'RaiseStatement') return branch.from
}

export function pythonFacts(doc: Text, body: Node, excerpt: (from: number, to: number, limit: number) => string,
  targets?: ReadonlyMap<number, CallTarget>) {
  const ranges: { kind: Fact['kind'], from: number, to: number, target?: CallTarget }[] = []
  const tries: Node[] = []
  const loops: Node[] = []
  let partial = false
  let awaited = false
  body.cursor().iterate(ref => {
    if (ranges.length > 32) return false
    const node = ref.node
    if (scopes.has(node.name) || node.name.endsWith('ComprehensionExpression') ||
        (node.name === 'ArgList' && node.getChild('for'))) {
      for (const range of ranges) {
        if (range.to > node.from) {
          range.to = node.from
          partial = true
        }
      }
      return false
    }
    const from = node.from
    switch (node.name) {
      case 'ForStatement':
      case 'WhileStatement':
        if (loops.length < 32) loops.push(node)
        break
      case 'TryStatement':
        if (tries.length < 32) tries.push(node)
        break
      case 'CallExpression': {
        const callee = node.firstChild
        if (callee?.name === 'VariableName' || callee?.name === 'MemberExpression') {
          const target = callee.name === 'VariableName' ? targets?.get(callee.from) : undefined
          ranges.push({ kind: 'call', from, to: callee.to, target })
        } else partial = true
        break
      }
      case 'ReturnStatement': ranges.push({ kind: 'return', from, to: node.to }); break
      case 'RaiseStatement': ranges.push({ kind: 'throw', from, to: node.to }); break
      case 'AwaitExpression':
        awaited = true
        ranges.push({ kind: 'await', from, to: node.to })
        break
      case 'IfStatement': {
        const to = guard(node)
        if (to) ranges.push({ kind: 'guard', from, to })
      }
    }
  })
  const facts = ranges.slice(0, 32).map(({ from, to, target, ...fact }) => locatedFact({
    ...fact, ...(target && { targetLine: target.line }), label: excerpt(from, to, 100), line: doc.lineAt(from).number,
  }, from, to, target?.offset))
  return { facts, awaited, tries, loops, partial: partial || ranges.length > 32 }
}
