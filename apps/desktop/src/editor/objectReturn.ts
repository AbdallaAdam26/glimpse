import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'

const excluded = new Set(('__proto__ await break case catch class const continue debugger default delete do else enum ' +
  'export extends false finally for function if implements import in instanceof interface let new null package private ' +
  'protected public return static super switch this throw true try typeof var void while with yield').split(' '))

function identifier(doc: Text, node: Node) {
  if (node.to - node.from > 48) return
  const name = doc.sliceString(node.from, node.to)
  if (/^[A-Za-z_$][\w$]*$/.test(name) && !excluded.has(name)) return name
}

export function objectReturn(doc: Text, expression: Node, statement?: Node) {
  if (expression.to - expression.from > 256) return
  const object = expression.name === 'ParenthesizedExpression' ? expression.firstChild?.nextSibling : expression
  if (object?.name !== 'ObjectExpression' || object !== expression && object.nextSibling?.name !== ')') return
  if (statement && /[\r\n\u2028\u2029]/.test(doc.sliceString(statement.from, expression.from))) return
  const keys = new Set<string>()
  const fields: string[] = []
  let item = object.firstChild?.nextSibling
  while (item && item.name !== '}') {
    const key = item.firstChild
    if (fields.length === 4 || item.name !== 'Property' || key?.name !== 'PropertyDefinition') return
    const name = identifier(doc, key)
    if (!name || keys.has(name)) return
    keys.add(name)
    const colon = key.nextSibling
    if (colon) {
      const value = colon.nextSibling
      if (colon.name !== ':' || value?.name !== 'VariableName' || value.nextSibling) return
      const source = identifier(doc, value)
      if (!source) return
      fields.push(source === name ? name : name + ' (from ' + source + ')')
    } else fields.push(name)
    item = item.nextSibling
    if (item?.name === ',') item = item.nextSibling
    else if (item?.name !== '}') return
  }
  if (!item || !fields.length) return
  const last = fields.pop()
  const prefix = fields.length ? fields.join(', ') + (fields.length > 1 ? ', and ' : ' and ') : ''
  const text = 'Returns an object with ' + prefix + last + '.'
  if (text.length <= 120) return { text, line: doc.lineAt(statement?.from ?? object.from).number }
}
