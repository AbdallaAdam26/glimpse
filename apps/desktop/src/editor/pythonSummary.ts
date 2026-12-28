import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'

export function pythonSummary(doc: Text, fn: Node, body: Node, literal?: Node) {
  if (body.to - body.from > 4096) return
  let statement: Node | undefined
  for (let child = body.firstChild?.nextSibling; child; child = child.nextSibling) {
    if (child.name === 'Comment' || child.from === literal?.from) continue
    if (statement) return
    statement = child
  }
  if (!statement) return
  let complex = false
  statement.cursor().iterate(node => {
    if (node.name === 'YieldExpression' || node.name === 'LambdaExpression' ||
        node.name === 'for' || node.name === 'NamedExpression' || node.name === 'ConditionalExpression') complex = true
    if (complex) return false
  })
  if (complex) return
  const returns = statement.name === 'ReturnStatement'
  if (!returns && statement.name !== 'ExpressionStatement') return
  let value = returns ? statement.firstChild?.nextSibling : statement.firstChild
  if (!value || value.nextSibling) return
  const awaited = value.name === 'AwaitExpression'
  if (awaited) {
    if (!fn.getChild('async')) return
    value = value.firstChild?.nextSibling
    if (!value) return
  }
  const call = value.name === 'CallExpression'
  if (!call && (!returns || awaited)) return
  const target = call ? value.firstChild : value
  if (!target || target.to - target.from > 64) return
  const name = doc.sliceString(target.from, target.to)
  if (!/^[\p{ID_Start}_]\p{ID_Continue}*(?:\.[\p{ID_Start}_]\p{ID_Continue}*)*$/u.test(name)) return
  const action = awaited ? (returns ? 'Awaits and returns the result of ' : 'Awaits the result of ')
    : call ? (returns ? 'Returns the result of ' : 'Calls ') : 'Returns '
  return { text: action + name + '.', line: doc.lineAt(statement.from).number }
}
