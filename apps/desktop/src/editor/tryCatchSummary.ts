import type { Text } from '@codemirror/state'
import { jsonParseFlow } from './branchFlow'
import type { Bindings } from './contextBindings'
import { simpleName } from './insightSyntax'
import type { Node } from './enclosing'
import { simpleBranch } from './conditionalSummary'

function returned(doc: Text, clause: Node) {
  const statements = clause.getChild('Block')?.getChildren('Statement')
  if (statements?.length !== 1 || statements[0].name !== 'ReturnStatement') return
  const statement = statements[0]
  const value = statement.getChild('Expression')
  if (!value || /[\r\n\u2028\u2029]/.test(doc.sliceString(statement.from, value.from))) return
  return { statement, value, line: doc.lineAt(statement.from).number }
}

function jsonInput(doc: Text, call: Node, bindings: Bindings) {
  const callee = call.firstChild
  if (!callee || simpleName(doc, callee) !== 'JSON.parse' || !bindings.isGlobal('JSON', call)) return
  const args = callee.nextSibling
  const input = args?.firstChild?.nextSibling
  if (args?.name === 'ArgList' && input?.name === 'VariableName' && input.nextSibling?.name === ')') {
    return simpleName(doc, input)
  }
}

export function tryCatchSummary(doc: Text, statement: Node, bindings?: Bindings) {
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
  const input = !awaited && bindings && jsonInput(doc, call, bindings)
  const text = input ? 'Parses ' + input + ' as JSON and returns ' + literal + ' if parsing throws.'
    : awaited ? 'Returns the awaited result of ' + expression + ', or ' + literal + ' on a throw or rejection.'
    : 'Returns ' + expression + ', or ' + literal + ' on a synchronous throw.'
  if (text.length > 120 || /[\r\n\u2028\u2029]/.test(text)) return
  const summary = { text, line: result.line }
  if (!input) return { summary }
  const branchFlow = jsonParseFlow(doc, input, call, result.statement, fallback.statement)
  if (fallback.value.name !== 'null') return { summary, branchFlow }
  return { summary, branchFlow, insight: {
    kind: 'tradeoff' as const, line: fallback.line,
    text: 'The null fallback is indistinguishable from a valid JSON null result.',
  } }
}
