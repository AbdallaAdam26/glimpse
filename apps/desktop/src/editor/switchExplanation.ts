import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { BranchFlow } from './branchFlow'
import type { Enclosing, Node } from './enclosing'
import { simpleValue } from './insightSyntax'

function defaultReturn(doc: Text, statement: Node) {
  const last = statement.getChild('SwitchBody')?.getChildren('ReturnStatement').at(-1)
  if (!last) return 'uses the default return'
  const value = last.getChild('Expression')
  if (!value) return 'returns without a value'
  const name = value.name !== 'String' && simpleValue(doc, value)
  return name ? 'returns ' + name : 'uses the default return'
}

export function switchExplanation(doc: Text, { body, fn }: Enclosing, flow: BranchFlow) {
  if (flow.form !== 'switch' || !flow.subject) return
  const statement = body.getChild('SwitchStatement')
  if (!statement) return
  const { line, kind } = flow.fallback
  const throws = kind === 'throw'
  const count = flow.guards.length
  const comparison = 'Compares ' + flow.subject + ' with ' + count + (count === 1 ? ' literal' : ' literals')
  const outcome = throws ? 'throws' : defaultReturn(doc, statement)
  const text = comparison + ' and ' + outcome + ' if none match.'
  const summary = text.length <= 120 ? { text, line: doc.lineAt(statement.from).number } : undefined
  const strength = throws
    ? 'The default stops unmatched values from producing a normal return.'
    : 'A single return handles all unmatched values.'
  const tradeoff = !throws ? 'New values take the same fallback until given their own case.'
    : fn.getChild('async') ? 'The throw rejects the returned promise.' : 'The exception propagates to the caller.'
  const insights: NonNullable<BlockContext['insights']> = [
    { kind: 'strength', text: strength, line },
    { kind: 'tradeoff', text: tradeoff, line },
  ]
  return { summary, insights }
}
