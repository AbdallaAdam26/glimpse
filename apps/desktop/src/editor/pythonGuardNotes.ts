import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { BranchFlow } from './branchFlow'
import type { Node } from './enclosing'

export function namedCondition(condition: string) {
  const simple = /^(not\s+)?([\p{ID_Start}_]\p{ID_Continue}*(?:\.[\p{ID_Start}_]\p{ID_Continue}*)*)$/u.exec(condition)
  return simple ? simple[2] + (simple[1] ? ' is falsy' : ' is truthy') : undefined
}

function operation(doc: Text, statement: Node) {
  const expression = statement.firstChild?.nextSibling
  if (!expression) return { action: 'returns None' }
  const call = expression.name === 'CallExpression'
  const target = call ? expression.firstChild : expression
  if (!target || target.to - target.from > 48) return
  const name = doc.sliceString(target.from, target.to)
  const named = /^[\p{ID_Start}_]\p{ID_Continue}*(?:\.[\p{ID_Start}_]\p{ID_Continue}*)*$/u.test(name)
  if (statement.name === 'RaiseStatement') {
    if (named && expression.to - expression.from <= 48) {
      const value = doc.sliceString(expression.from, expression.to)
      if (!/[.!?]\s/.test(value)) return { action: 'raises ' + value }
    }
    return
  }
  if (call && named) return { action: 'returns the result of ' + name, call: name }
  if (named || target.name === 'Number') return { action: 'returns ' + name }
}

export function guardNotes(doc: Text, flow: BranchFlow, first: Node, last: Node) {
  const guard = flow.guards[0]
  const result = operation(doc, first)
  const fallback = operation(doc, last)
  const insights: NonNullable<BlockContext['insights']> = []
  if (guard.exit.kind === 'return' && result && !result.call && fallback?.call) {
    insights.push({
      kind: 'strength', line: guard.exit.line,
      text: 'The early return skips the fallback call to ' + fallback.call + '.',
    })
  }
  const raised = flow.guards.find(item => item.exit.kind === 'throw')?.exit ??
    (flow.fallback.kind === 'throw' ? flow.fallback : undefined)
  if (raised && (flow.fallback.kind === 'return' || flow.guards.some(item => item.exit.kind === 'return'))) {
    insights.push({
      kind: 'tradeoff', line: raised.line,
      text: 'An exception on this path can propagate to the caller.',
    })
  }
  const notes = insights.length ? { insights } : {}
  if (!result || guard.condition.length > 48 || /["'\\]/.test(guard.condition)) return notes
  const test = namedCondition(guard.condition) ?? guard.condition
  let text = result.action[0].toUpperCase() + result.action.slice(1) + ' when ' + test
  if (flow.guards.length === 1 && fallback && fallback.action !== result.action) {
    text += ' and otherwise ' + fallback.action
  }
  if (text.length < 120) return { ...notes, summary: { text: text + '.', line: guard.line } }
  return notes
}
