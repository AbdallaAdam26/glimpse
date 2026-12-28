import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'

function argument(doc: Text, node: Node, callback: boolean) {
  if (node.to - node.from > 48) return
  const value = doc.sliceString(node.from, node.to)
  if (node.name === 'Identifier' || node.name === 'ScopedIdentifier') {
    if (!/^[\p{XID_Continue}#]+(?:::[\p{XID_Continue}#]+)*$/u.test(value)) return
    return callback ? value + ' in callback position' : 'explicit value ' + value
  }
  if (callback) return
  if (node.name === 'String' || node.name === 'RawString') return 'a string literal'
  if (['Integer', 'Float', 'Boolean'].includes(node.name)) return 'explicit value ' + value
  const operand = node.lastChild
  if (node.name === 'UnaryExpression' && operand && ['Integer', 'Float'].includes(operand.name) &&
      value === '-' + doc.sliceString(operand.from, operand.to)) return 'explicit value ' + value
}

export function rustFallback(doc: Text, receiver: Node, target: string, method: string, arg: Node) {
  if (!['unwrap_or', 'unwrap_or_else', 'unwrap_or_default'].includes(method)) return
  if (!['Identifier', 'self', 'FieldExpression'].includes(receiver.name) ||
      !/^[\p{XID_Continue}#]+(?:\.[\p{XID_Continue}#]+)*$/u.test(target)) return
  if (method === 'unwrap_or_default') {
    if (arg.name === ')') return 'Calls unwrap_or_default() on ' + target + '.'
    return
  }
  const end = arg.nextSibling
  if (end?.name !== ')' && !(end?.name === ',' && end.nextSibling?.name === ')')) return
  const detail = argument(doc, arg, method === 'unwrap_or_else')
  if (!detail) return
  const text = 'Calls ' + method + ' on ' + target + ' with ' + detail + '.'
  if (text.length <= 120) return text
}
