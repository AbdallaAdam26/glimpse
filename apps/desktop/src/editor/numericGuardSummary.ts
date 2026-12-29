import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'
import type { GuardCheck } from './guardBehavior'
import { simpleName } from './insightSyntax'

function initializer(doc: Text, statement: Node, name: string) {
  const id = statement.getChild('VariableDefinition')
  if (id && doc.sliceString(id.from, id.to) === name) return statement.getChild('Expression')
}

function directLoad(doc: Text, value: Node | null | undefined) {
  if (value?.name !== 'CallExpression' || value.firstChild?.name !== 'VariableName' ||
      !simpleName(doc, value.firstChild)) return false
  const args = value.firstChild.nextSibling
  if (args?.name !== 'ArgList') return false
  for (let arg = args.firstChild; arg; arg = arg.nextSibling) {
    if (!['(', ')', ',', 'VariableName'].includes(arg.name)) return false
  }
  return true
}

export function numericGuardSummary(doc: Text, statements: Node[], checks: GuardCheck[], result: Node) {
  const [object, presence, numeric] = checks
  if (object?.kind !== 'object' || presence?.kind !== 'property' || presence.name !== object.name ||
      numeric?.kind !== 'type' || numeric.type !== 'number' || numeric.name === object.name) return
  if (statements.length === 6) {
    if (!directLoad(doc, initializer(doc, statements[0], object.name))) return
  } else if (statements.length !== 5) return

  const alias = initializer(doc, statements[statements.length - 3], numeric.name)
  if (!alias || simpleName(doc, alias) !== object.name + '.' + presence.property) return
  const left = result.firstChild
  const op = left?.nextSibling
  if (op?.name !== 'CompareOp') return
  const operator = doc.sliceString(op.from, op.to)
  if (!['>', '>=', '<', '<='].includes(operator)) return
  const limit = simpleName(doc, result.lastChild)
  if (!limit || limit === numeric.name || limit === object.name || simpleName(doc, left) !== numeric.name) return
  const text = 'Returns true only if ' + object.name + ' has a numeric ' + presence.property +
    ' and ' + numeric.name + ' ' + operator + ' ' + limit + '.'
  if (text.length <= 120) return text
}
