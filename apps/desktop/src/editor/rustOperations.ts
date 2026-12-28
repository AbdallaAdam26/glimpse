import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'
import { rustFallback } from './rustFallback'
import { guardEnd, nestedRustScope } from './rustFacts'

function shortSource(doc: Text, node: Node, end = node.to) {
  if (end - node.from > 56) return
  let unsafe = false
  node.cursor().iterate(ref => {
    if (unsafe || ref.from >= end) return false
    if (nestedRustScope(ref.node) || ref.name.endsWith('Comment') || ref.name === 'ReturnExpression') unsafe = true
  })
  if (unsafe) return
  const text = doc.sliceString(node.from, end).trim()
  if (/^[\p{XID_Continue} #.:(),!<>=&|+*-]+$/u.test(text)) return text
}

export function earlyReturn(doc: Text, statement: Node) {
  const branch = statement.firstChild
  if (branch?.name !== 'IfExpression' || branch.getChild('LetDeclaration')) return
  const end = guardEnd(branch)
  const test = end && shortSource(doc, branch, end)
  if (test && test.startsWith('if ')) return test.slice(3).trim()
}

function methodCall(doc: Text, call: Node) {
  const field = call.firstChild
  const name = field?.getChild('FieldIdentifier')
  const receiver = field?.firstChild
  const args = call.getChild('ArgList')
  if (field?.name !== 'FieldExpression' || !name || !receiver || !args) return
  const target = shortSource(doc, receiver)
  if (!target) return
  const method = doc.sliceString(name.from, name.to)
  const arg = args.firstChild?.nextSibling
  if (method === 'unwrap' && arg?.name === ')') return { name: method, from: name.from, text: 'Calls unwrap() on ' + target + '.' }
  if (method === 'expect' && (arg?.name === 'String' || arg?.name === 'RawString') && arg.nextSibling?.name === ')') {
    return { name: method, from: name.from, text: 'Calls expect on ' + target + ' with a string literal.' }
  }
  if (!arg || call.parent?.name === 'AwaitExpression' || call.parent?.name === 'TryExpression') return
  const text = rustFallback(doc, receiver, target, method, arg)
  if (text) return { name: method, from: name.from, text }
}

export function operation(doc: Text, statement: Node) {
  const head = statement.firstChild
  if (!head || head.name === 'Attribute' || statement.getChild('else')) return
  let value
  if (statement.name === 'LetDeclaration') value = statement.getChild('=')?.nextSibling
  if (statement.name === 'ExpressionStatement') {
    value = head.name === 'ReturnExpression' ? head.firstChild?.nextSibling : head
  }
  if (!value) return
  const question = value.name === 'TryExpression' ? value.to - 1 : undefined
  if (question !== undefined) value = value.firstChild
  const awaited = value?.name === 'AwaitExpression' ? value.getChild('await') : null
  const call = awaited ? value?.firstChild : value
  if (!call || !value) return
  const method = call.name === 'CallExpression' ? methodCall(doc, call) : undefined
  const source = shortSource(doc, call)
  if (!source && !method) return
  const callee = call.name === 'CallExpression' ? call.firstChild : null
  const direct = callee?.name === 'Identifier' && source ? callee : undefined
  const operand = awaited ? shortSource(doc, value) : source
  const propagation = operand && question !== undefined ? { source: operand, question } : undefined
  return { propagation, awaited, method, direct }
}
