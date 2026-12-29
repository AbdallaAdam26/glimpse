import type { Text } from '@codemirror/state'
import { directCallee } from './callers'
import type { Bindings } from './contextBindings'
import type { Node } from './enclosing'
import { simpleName } from './insightSyntax'

function directCalls(args: Node) {
  const array = args.getChild('ArrayExpression')
  if (!array || args.firstChild?.nextSibling?.from !== array.from) return false
  const next = array.nextSibling
  if ((next?.name === ',' ? next.nextSibling : next)?.name !== ')') return false
  let count = 0
  let expectCall = true
  for (let item = array.firstChild?.nextSibling; item; item = item.nextSibling) {
    if (item.name === ']') return count >= 2
    if (item.name === 'LineComment' || item.name === 'BlockComment') continue
    if (expectCall) {
      if (item.name !== 'CallExpression' || !directCallee(item) || item.getChild('?.')) return false
      count++
    } else if (item.name !== ',') return false
    expectCall = !expectCall
  }
  return false
}

function outer(node: Node) {
  while (node.parent?.name === 'ParenthesizedExpression') node = node.parent
  return node
}

export function promiseAll(doc: Text, fn: Node, bindings: Bindings, call: Node) {
  const name = simpleName(doc, call.firstChild)
  if (name !== 'Promise.all' && name !== 'Promise.allSettled') return
  if (call.getChild('?.') || !bindings.isGlobal('Promise', call)) return
  const args = call.getChild('ArgList')
  if (!args || !directCalls(args)) return
  const use = outer(call).parent
  const awaited = use?.name === 'AwaitExpression'
  if (awaited && !fn.getChild('async')) return
  const parent = awaited ? outer(use).parent : use
  if (!parent) return
  const returned = parent.name === 'ReturnStatement' || parent.name === 'ArrowFunction' && parent.from === fn.from
  if (!returned && !(awaited && (parent.name === 'VariableDeclaration' || parent.name === 'ExpressionStatement' ||
      parent.name === 'AssignmentExpression' && parent.getChild('Equals')))) return
  return { name, awaited }
}
