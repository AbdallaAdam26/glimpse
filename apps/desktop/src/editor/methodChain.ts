import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'
import { simpleName } from './insightSyntax'

function method(doc: Text, call: Node, allowArrow = false) {
  if (call.name !== 'CallExpression') return
  const member = call.firstChild
  const args = member?.nextSibling
  if (member?.name !== 'MemberExpression' || args?.name !== 'ArgList' || args.nextSibling) return
  const arg = args.firstChild?.nextSibling
  if (!arg) return
  if (arg.name !== ')') {
    if (arg.name !== 'VariableName' && !(allowArrow && arg.name === 'ArrowFunction')) return
    if (arg.nextSibling?.name !== ')') return
  }
  const receiver = member.firstChild
  const dot = receiver?.nextSibling
  const property = dot?.nextSibling
  if (!receiver || dot?.name !== '.' || property?.name !== 'PropertyName' || property.nextSibling) return
  const name = doc.sliceString(property.from, property.to)
  if (/^[A-Za-z_$][\w$]*$/.test(name)) return { receiver, name, arg }
}

function projection(doc: Text, arrow: Node) {
  const params = arrow.firstChild
  const operator = params?.nextSibling
  const body = operator?.nextSibling
  if (params?.name !== 'ParamList' || operator?.name !== 'Arrow' || body?.name !== 'MemberExpression' ||
      body.nextSibling || body.firstChild?.name !== 'VariableName') return
  const id = params.getChild('VariableDefinition')
  if (!id || id.to - id.from > 48) return
  if (id.prevSibling || id.nextSibling) {
    if (id.prevSibling?.name !== '(' || id.nextSibling?.name !== ')') return
  }
  const access = simpleName(doc, body)
  if (access && simpleName(doc, body.firstChild) === doc.sliceString(id.from, id.to)) return access
}

export function filterMap(doc: Text, expression: Node) {
  const map = method(doc, expression, true)
  if (map?.name !== 'map') return
  const filter = method(doc, map.receiver)
  if (filter?.name !== 'filter' || filter.receiver.name !== 'VariableName') return
  const base = simpleName(doc, filter.receiver)
  const predicate = simpleName(doc, filter.arg)
  const property = map.arg.name === 'ArrowFunction' && projection(doc, map.arg)
  const transform = property ? 'a callback that reads ' + property : simpleName(doc, map.arg)
  if (base && predicate && transform) return `Calls ${base}.filter with ${predicate}, then returns the result of map with ${transform}`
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
