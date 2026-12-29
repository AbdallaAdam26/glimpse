import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'
import { simpleName } from './insightSyntax'

function method(doc: Text, call: Node) {
  if (call.name !== 'CallExpression') return
  const member = call.firstChild
  const args = member?.nextSibling
  if (member?.name !== 'MemberExpression' || args?.name !== 'ArgList' || args.nextSibling) return
  const arg = args.firstChild?.nextSibling
  if (arg?.name !== ')' && !(arg?.name === 'VariableName' && arg.nextSibling?.name === ')')) return
  const receiver = member.firstChild
  const dot = receiver?.nextSibling
  const property = dot?.nextSibling
  if (!receiver || dot?.name !== '.' || property?.name !== 'PropertyName' || property.nextSibling) return
  const name = doc.sliceString(property.from, property.to)
  if (/^[A-Za-z_$][\w$]*$/.test(name)) return { receiver, name }
}

export function methodChain(doc: Text, expression: Node, validName?: (name: string) => boolean) {
  const last = method(doc, expression)
  if (!last) return
  const first = method(doc, last.receiver)
  if (first?.receiver.name !== 'VariableName') return
  const base = simpleName(doc, first.receiver)
  if (!base || validName && ![base, first.name, last.name].every(validName)) return
  return `Calls ${base}.${first.name}, then calls ${last.name} on the result and returns it`
}
