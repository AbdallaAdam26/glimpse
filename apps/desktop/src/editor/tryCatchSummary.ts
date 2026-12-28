import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'
import { simpleBranch } from './conditionalSummary'

function returned(doc: Text, clause: Node) {
  const statements = clause.getChild('Block')?.getChildren('Statement')
  if (statements?.length !== 1 || statements[0].name !== 'ReturnStatement') return
  const statement = statements[0]
  const value = statement.getChild('Expression')
  if (!value || /[\r\n\u2028\u2029]/.test(doc.sliceString(statement.from, value.from))) return
  return { value, line: doc.lineAt(statement.from).number }
}

export function tryCatchSummary(doc: Text, statement: Node) {
  const handler = statement.getChild('CatchClause')
  if (!handler || statement.getChild('FinallyClause')) return
  if (handler.getChild('(') && !handler.getChild('VariableDefinition')) return
  const result = returned(doc, statement)
  const fallback = returned(doc, handler)
  if (!result || !fallback || !['null', 'BooleanLiteral', 'Number', 'String'].includes(fallback.value.name)) return
  const awaited = result.value.name === 'AwaitExpression'
  const call = awaited ? result.value.getChild('Expression') : result.value
  if (call?.name !== 'CallExpression') return
  const expression = simpleBranch(doc, call)
  const literal = simpleBranch(doc, fallback.value)
  if (!expression || !literal) return
  const text = awaited
    ? 'Returns the awaited result of ' + expression + ', or ' + literal + ' on a throw or rejection.'
    : 'Returns ' + expression + ', or ' + literal + ' on a synchronous throw.'
  if (text.length > 120 || /[\r\n\u2028\u2029]/.test(text)) return
  return { summary: { text, line: result.line } }
}
