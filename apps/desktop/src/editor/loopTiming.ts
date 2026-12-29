import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { Node } from './enclosing'

export function loopTiming(line: number, expression: string, loop = 'for'): NonNullable<BlockContext['insights']> {
  return [
    { kind: 'behavior', line, text: `Awaits ${expression} in the ${loop} loop.` },
    { kind: 'strength', line, text: 'The loop waits before starting another iteration, so these awaits do not overlap.' },
    { kind: 'tradeoff', line, text: 'Wait times can add up across iterations.' },
  ]
}

export function timedCall(doc: Text, binding: Node, iterable: Node, keyword: Node, call: Node,
  identifier: 'Identifier' | 'VariableName') {
  if (call.name !== 'CallExpression' || keyword.name !== 'await') return
  const name = call.firstChild
  const args = name?.nextSibling
  const arg = args?.firstChild?.nextSibling
  if (name?.name !== identifier || args?.name !== 'ArgList' || args.nextSibling ||
      arg?.name !== identifier || arg.nextSibling?.name !== ')') return
  const callee = doc.sliceString(name.from, name.to)
  const item = doc.sliceString(binding.from, binding.to)
  const source = doc.sliceString(iterable.from, iterable.to)
  if (![callee, item, source].every(value => /^[\p{XID_Start}_]\p{XID_Continue}{0,47}$/u.test(value)) ||
      item !== doc.sliceString(arg.from, arg.to) || item === source || item === callee) return
  return loopTiming(doc.lineAt(keyword.from).number, callee + '(' + item + ')')
}
