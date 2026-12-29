import type { Text } from '@codemirror/state'
import { flowPosition, type BranchFlow } from './branchFlow'
import type { Node } from './enclosing'

function literalKey(pattern: Node, text: string) {
  const value = pattern.firstChild
  if (pattern.name !== 'LiteralPattern' || !value || value.nextSibling) return
  if (value.name === 'Integer' && /^[0-9]+$/.test(text)) return text.replace(/^0+(?=\d)/, '')
  if (value.name === 'String' && /^"[^"\\\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]*"$/u.test(text)) return text
}

function next(node: Node) {
  let sibling = node.nextSibling
  while (sibling?.name.endsWith('Comment')) sibling = sibling.nextSibling
  return sibling
}

export function rustMatch(doc: Text, item: Node, resultText: (node: Node) => string | undefined): BranchFlow | undefined {
  const match = item.firstChild
  if (match?.name !== 'MatchExpression' || match.nextSibling || match.firstChild?.name !== 'match') return
  const name = match.firstChild.nextSibling
  const arms = name?.nextSibling
  if (name?.name !== 'Identifier' || name.to - name.from > 100 || arms?.name !== 'MatchBlock' || arms.nextSibling) return
  const subject = doc.sliceString(name.from, name.to)
  if (!/^[_\p{XID_Start}]\p{XID_Continue}*$/u.test(subject) || subject === '_') return
  const open = arms.firstChild
  if (open?.name !== '{') return
  const guards: BranchFlow['guards'] = []
  const seen = new Set<string>()
  let patternType: string | undefined
  for (let arm = next(open); arm?.name === 'MatchArm'; arm = next(arm)) {
    const pattern = arm.firstChild
    const arrow = pattern?.nextSibling
    const value = arrow?.nextSibling
    if (!pattern || pattern.to - pattern.from > 100 || arrow?.name !== '=>' || !value) return
    const comma = value.nextSibling
    if (comma && (comma.name !== ',' || comma.nextSibling)) return
    const label = resultText(value)
    if (!label) return
    const exit: BranchFlow['fallback'] = { kind: 'return', label, ...flowPosition(doc, value) }
    if (pattern.name === '_') {
      if (!guards.length || next(arm)?.name !== '}') return
      return { form: 'match', subject, guards, fallback: exit }
    }
    if (!comma || guards.length === 4) return
    const condition = doc.sliceString(pattern.from, pattern.to)
    const key = literalKey(pattern, condition)
    if (key === undefined || seen.has(key)) return
    patternType ??= pattern.firstChild?.name
    if (pattern.firstChild?.name !== patternType) return
    seen.add(key)
    guards.push({ condition, ...flowPosition(doc, pattern), exit })
  }
}

export function matchSummary(doc: Text, body: Node, flow: BranchFlow) {
  const statement = body.getChild('ExpressionStatement')
  if (!statement || flow.form !== 'match' || !flow.subject) return
  const count = flow.guards.length
  const fallback = flow.fallback.label
  const outcome = /^(?:[0-9]+|[_\p{XID_Start}]\p{XID_Continue}*(?:\(\))?)$/u.test(fallback)
    ? 'falls back to ' + fallback : 'uses the wildcard arm otherwise'
  const text = 'Matches ' + flow.subject + ' against ' + count + (count === 1 ? ' literal' : ' literals') + ' and ' + outcome + '.'
  if (text.length <= 120) return { text, line: doc.lineAt(statement.from).number }
}
