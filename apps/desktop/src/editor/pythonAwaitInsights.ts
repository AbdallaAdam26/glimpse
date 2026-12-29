import { timedCall } from './loopTiming'
import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { Node } from './enclosing'
import type { pythonCallIndex } from './pythonCalls'

type Calls = NonNullable<ReturnType<typeof pythonCallIndex>>
const simple = new Set(['VariableName', 'Number', 'String', 'Boolean', 'None'])

function directAwait(doc: Text, value: Node, calls: Calls, owner: Node) {
  if (value.name !== 'AwaitExpression' || value.firstChild?.name !== 'await') return false
  const call = value.firstChild.nextSibling
  if (call?.name !== 'CallExpression' || call.nextSibling) return false
  const id = call.firstChild
  if (id?.name !== 'VariableName' || !calls.targets.has(id.from)) return false
  const target = calls.definitions.get(owner.from)?.get(doc.sliceString(id.from, id.to))
  if (!target?.getChild('async')) return false
  const args = id.nextSibling
  if (args?.name !== 'ArgList' || args.nextSibling) return false
  for (let arg = args.firstChild; arg; arg = arg.nextSibling) {
    if (!simple.has(arg.name) && !['(', ')', ',', 'Comment'].includes(arg.name)) return false
  }
  return true
}

export function pythonAwaitInsights(doc: Text, fn: Node, body: Node, calls: Calls, literal?: Node) {
  if (body.to - body.from > 4096 || !fn.getChild('async')) return
  for (let parent = fn.parent; parent; parent = parent.parent) {
    if (parent.name === 'FunctionDefinition') return
  }
  let returned = false
  const lines: number[] = []
  for (let item = body.firstChild?.nextSibling; item; item = item.nextSibling) {
    if (item.name === 'Comment' || item.from === literal?.from) continue
    if (returned) return
    let value = item.firstChild
    if (item.name === 'AssignStatement') {
      if (value?.name !== 'VariableName' || value.nextSibling?.name !== 'AssignOp') return
      value = value.nextSibling.nextSibling
    } else if (item.name === 'ReturnStatement') {
      returned = true
      value = value?.nextSibling ?? null
      if (!value || !value.nextSibling && simple.has(value.name)) continue
    } else if (item.name !== 'ExpressionStatement') return
    if (!value || value.nextSibling) return
    if (value.name === 'ParenthesizedExpression') {
      value = value.firstChild?.nextSibling ?? null
      if (value?.nextSibling?.name !== ')') return
    }
    if (!directAwait(doc, value, calls, fn)) return
    lines.push(doc.lineAt(value.from).number)
  }
  if (lines.length < 2) return
  const count = lines.length === 2 ? 'two' : String(lines.length)
  const summary = { line: lines[0], text: 'Awaits ' + count + ' operations in sequence.' }
  const insights: NonNullable<BlockContext['insights']> = [
    { kind: 'behavior', ...summary },
    { kind: 'tradeoff', line: lines[1], text: 'The second await follows the first, so time spent waiting can add up.' },
  ]
  return { summary, insights }
}

export function pythonLoopTiming(doc: Text, fn: Node, body: Node, literal?: Node) {
  if (body.to - body.from > 4096 || !fn.getChild('async')) return
  if (fn.parent?.name !== 'Script' && fn.parent?.parent?.name !== 'ClassDefinition') return
  let loop = body.firstChild?.nextSibling
  while (loop && (loop.name === 'Comment' || loop.from === literal?.from)) loop = loop.nextSibling
  if (loop?.name !== 'ForStatement' || loop.to - loop.from > 512 || loop.firstChild?.name !== 'for') return
  const binding = loop.firstChild.nextSibling
  const separator = binding?.nextSibling
  const iterable = separator?.nextSibling
  const suite = iterable?.nextSibling
  if (binding?.name !== 'VariableName' || separator?.name !== 'in' || iterable?.name !== 'VariableName' ||
      suite?.name !== 'Body' || suite.nextSibling) return
  const statement = suite.firstChild?.nextSibling
  const value = statement?.firstChild
  if (statement?.name !== 'ExpressionStatement' || statement.nextSibling ||
      value?.name !== 'AwaitExpression' || value.nextSibling) return
  const keyword = value.firstChild
  const call = keyword?.nextSibling
  if (keyword && call && !call.nextSibling) return timedCall(doc, binding, iterable, keyword, call, 'VariableName')
}
