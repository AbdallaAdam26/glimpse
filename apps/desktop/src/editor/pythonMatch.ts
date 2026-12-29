import type { Text } from '@codemirror/state'
import { flowPosition, type BranchFlow } from './branchFlow'
import type { Node } from './enclosing'

type ReadExit = (doc: Text, node: Node) => BranchFlow['fallback'] | undefined

function literalKey(pattern: Node, text: string) {
  const literal = pattern.firstChild
  if (pattern.name !== 'LiteralPattern' || !literal || literal.nextSibling) return
  if (literal.name === 'Number' && /^(?:0|[1-9]\d*)$/.test(text)) return text
  if (literal.name === 'String' && /^(?:"[^"]*"|'[^']*')$/.test(text) &&
      !/[\\\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(text)) return text.slice(1, -1)
}

function next(node: Node) {
  let sibling = node.nextSibling
  while (sibling?.name === 'Comment') sibling = sibling.nextSibling
  return sibling
}

function summary(doc: Text, match: Node, subject: string, count: number, statement: Node) {
  const value = statement.firstChild?.nextSibling
  let outcome = 'uses the wildcard return'
  if (statement.name === 'RaiseStatement') outcome = 'raises'
  else if (!value) outcome = 'returns None'
  else if (value.name === 'CallExpression' && value.firstChild?.name === 'VariableName') {
    outcome = 'returns the result of ' + doc.sliceString(value.firstChild.from, value.firstChild.to)
  } else if (['VariableName', 'Boolean', 'None', 'Number'].includes(value.name)) {
    outcome = 'returns ' + doc.sliceString(value.from, value.to)
  }
  const text = 'Matches ' + subject + ' against ' + count + (count === 1 ? ' literal' : ' literals') +
    ' and ' + outcome + ' if none match.'
  if (text.length <= 120) return { text, line: doc.lineAt(match.from).number }
}

export function pythonMatch(doc: Text, match: Node, readExit: ReadExit) {
  const name = match.firstChild?.nextSibling
  const body = name?.nextSibling
  if (match.firstChild?.name !== 'match' || name?.name !== 'VariableName' || name.to - name.from > 100 ||
      body?.name !== 'MatchBody' || body.nextSibling || body.firstChild?.name !== ':') return
  const subject = doc.sliceString(name.from, name.to)
  if (!/^[_\p{XID_Start}]\p{XID_Continue}*$/u.test(subject)) return
  const guards: BranchFlow['guards'] = []
  const seen = new Set<string>()
  let patternType: string | undefined
  for (let clause = next(body.firstChild); clause?.name === 'MatchClause'; clause = next(clause)) {
    const keyword = clause.firstChild
    const pattern = keyword?.nextSibling
    const suite = pattern?.nextSibling
    if (keyword?.name !== 'case' || !pattern || pattern.to - pattern.from > 100 ||
        suite?.name !== 'Body' || suite.nextSibling || suite.firstChild?.name !== ':') return
    const statement = next(suite.firstChild)
    if (!statement || next(statement)) return
    const exit = readExit(doc, statement)
    if (!exit) return
    const condition = doc.sliceString(pattern.from, pattern.to)
    if (pattern.name === 'CapturePattern' && condition === '_') {
      if (!guards.length || next(clause)) return
      const branchFlow: BranchFlow = { form: 'pythonMatch', subject, guards, fallback: exit }
      const note = summary(doc, match, subject, guards.length, statement)
      return { branchFlow, ...(note && { summary: note }) }
    }
    const key = literalKey(pattern, condition)
    if (guards.length === 4 || key === undefined || seen.has(key)) return
    patternType ??= pattern.firstChild?.name
    if (pattern.firstChild?.name !== patternType) return
    seen.add(key)
    guards.push({ condition, ...flowPosition(doc, keyword), exit })
  }
}
