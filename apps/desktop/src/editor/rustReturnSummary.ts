import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'

function returnedValue(statement: Node) {
  const head = statement.firstChild
  if (statement.name !== 'ExpressionStatement' || !head) return
  if (head.name !== 'ReturnExpression') return head.nextSibling ? undefined : head
  if (head.nextSibling && (head.nextSibling.name !== ';' || head.nextSibling.nextSibling)) return
  const value = head.firstChild?.nextSibling
  if (value && !value.nextSibling) return value
}

function identifier(doc: Text, node: Node | null) {
  if (node?.name !== 'Identifier' || node.to - node.from > 48) return
  const name = doc.sliceString(node.from, node.to)
  if (name !== '_' && /^(?:r#)?[_\p{XID_Start}]\p{XID_Continue}*$/u.test(name)) return name
}

export function rustReturnSummary(doc: Text, statement: Node) {
  const value = returnedValue(statement)
  if (!value || value.to - value.from > 56) return
  const line = doc.lineAt(value.from).number
  if (value.name === 'CallExpression') {
    const callee = value.firstChild
    const name = identifier(doc, callee)
    const args = callee?.nextSibling
    if (!name || args?.name !== 'ArgList' || args.nextSibling || args.firstChild?.name !== '(') return
    const arg = args.firstChild.nextSibling
    const close = identifier(doc, arg) ? arg?.nextSibling : arg
    if (close?.name !== ')' || close.nextSibling) return
    return { line, text: 'Returns the result of ' + name + '.' }
  }
  const text = doc.sliceString(value.from, value.to)
  if (value.name === 'Boolean' || identifier(doc, value) || (value.name === 'Integer' && /^\d{1,3}$/.test(text))) {
    return { line, text: 'Returns ' + text + '.' }
  }
}
