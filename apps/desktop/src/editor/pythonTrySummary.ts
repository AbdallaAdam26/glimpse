import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'
import { pythonBranch } from './pythonConditional'

function returned(doc: Text, body: Node) {
  const statement = body.firstChild?.nextSibling
  if (statement?.name !== 'ReturnStatement' || statement.nextSibling) return
  const value = statement.firstChild?.nextSibling
  if (!value || value.nextSibling || value.to - value.from > 48 || !pythonBranch(doc, value)) return
  return { kind: value.name, text: doc.sliceString(value.from, value.to), line: doc.lineAt(statement.from).number }
}

export function pythonTrySummary(doc: Text, statement: Node) {
  const attempt = statement.firstChild?.nextSibling
  const keyword = attempt?.nextSibling
  const type = keyword?.nextSibling
  const handler = type?.nextSibling
  if (attempt?.name !== 'Body' || keyword?.name !== 'except' || type?.name !== 'VariableName' ||
      type.to - type.from > 48 || handler?.name !== 'Body' || handler.nextSibling) return
  const result = returned(doc, attempt)
  const fallback = returned(doc, handler)
  if (result?.kind !== 'CallExpression' || !fallback || !['None', 'Boolean', 'Number', 'String'].includes(fallback.kind)) return
  const name = doc.sliceString(type.from, type.to)
  const text = 'Returns ' + result.text + ', or ' + fallback.text + ' in the ' + name + ' handler.'
  if (text.length > 120 || /[\r\n\u2028\u2029]/.test(text)) return
  return { summary: { text, line: result.line } }
}
