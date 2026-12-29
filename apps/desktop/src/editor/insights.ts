import { loopTiming } from './loopTiming'
import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { Bindings } from './contextBindings'
import type { Enclosing, Node } from './enclosing'
import { loopAwait } from './loopAwait'
import { promiseAll } from './promiseAll'
import { exitText, guardExit, operation, resultText, simpleName } from './insightSyntax'

type Insights = NonNullable<BlockContext['insights']>

function locallyCaught(call: Node, fn: Node) {
  for (let parent = call.parent; parent && parent.from > fn.from; parent = parent.parent) {
    if (parent.name === 'TryStatement' && parent.getChild('CatchClause') &&
        call.to <= (parent.getChild('Block')?.to ?? 0)) return true
  }
  return false
}

function directOperation(doc: Text, statement: Node) {
  if (!['ReturnStatement', 'ExpressionStatement', 'VariableDeclaration'].includes(statement.name)) return
  if (statement.getChild(',')) return
  return operation(doc, statement.getChild('Expression'))
}

export function sourceInsights(doc: Text, { body, fn }: Enclosing, bindings: Bindings, calls: Node[], complete: boolean) {
  const insights: Insights = []
  function add(kind: Insights[number]['kind'], text: string, node: Node) {
    insights.push({ kind, text, line: doc.lineAt(node.from).number })
  }

  const statements = body.name === 'Block' ? body.getChildren('Statement').filter(node => node.name !== ';') : []
  const exit = statements.find(node => node.name === 'ReturnStatement' || node.name === 'ThrowStatement')
  const parse = calls.find(call => call.from < (exit?.to ?? fn.to) &&
    simpleName(doc, call.firstChild) === 'JSON.parse' && bindings.isGlobal('JSON', call) && !call.getChild('?.'))
  let combined
  let settled: Node | undefined
  for (const call of calls) {
    if (call.from >= (exit?.to ?? fn.to)) break
    const candidate = promiseAll(doc, fn, bindings, call)
    if (!candidate) continue
    if (candidate.name === 'Promise.allSettled') {
      if (complete) settled ??= call
      continue
    }
    if (combined && !combined.caught) continue
    const caught = candidate.awaited && locallyCaught(call, fn)
    if (!combined || !caught) combined = { call, caught }
  }
  const index = statements.findIndex(node => !['ExpressionStatement', 'VariableDeclaration'].includes(node.name))
  const branch = statements[index]
  const loop = complete && branch && loopAwait(doc, fn, branch)
  if (loop) insights.push(...loopTiming(doc.lineAt(loop.awaited.from).number, loop.expression, 'for-of'))
  const guard = branch && guardExit(doc, branch)
  if (guard) {
    add('behavior', guard.text, branch)
    const next = statements[index + 1]
    if (guard.returns && next) {
      const name = parse && next.getChild('Expression')?.from === parse.from
        ? 'JSON.parse' : directOperation(doc, next)?.name
      if (name) add('strength', 'The early return skips the call to ' + name + '.', branch)
    }
  }

  if (parse) {
    const argument = parse.getChild('ArgList')?.getChild('Expression') ?? null
    const name = simpleName(doc, argument)
    add('behavior', name ? 'Parses ' + name + ' as JSON.' : 'Calls JSON.parse.', parse)
    if (argument && (name || argument.name === 'CallExpression') && !locallyCaught(parse, fn)) {
      add('tradeoff', 'Malformed input can make JSON.parse throw a SyntaxError.', parse)
    }
  }

  if (combined) {
    add('behavior', 'Promise.all fulfills with an array of values in input order.', combined.call)
    if (!combined.caught) {
      add('tradeoff', 'If any input rejects, the combined promise rejects.', combined.call)
    }
  }

  if (settled) {
    add('behavior', 'Promise.allSettled reports each outcome in input order. A synchronous throw while building the array prevents the call.', settled)
    add('strength', 'Fulfilled values and rejection reasons are available together.', settled)
    add('tradeoff', 'Even after a rejection, Promise.allSettled waits for the slowest input to settle.', settled)
  }

  let previous
  for (const statement of statements) {
    const current = directOperation(doc, statement)
    if (previous?.awaited && current?.awaited) {
      const timing = current.name === previous.name
        ? 'The second call to ' + current.name + ' waits for the first'
        : 'The call to ' + current.name + ' waits for ' + previous.name
      add('tradeoff', timing + ' to finish, so their wait times can add up.', current.node)
      break
    }
    if (statement.name === 'ReturnStatement' || statement.name === 'ThrowStatement') break
    previous = current
  }

  if (!loop && !guard && !parse && !combined && !settled) {
    const behavior = body.name !== 'Block' ? resultText(doc, body)
      : exit && exit.from === branch?.from ? exitText(doc, exit) : undefined
    if (behavior) add('behavior', behavior + '.', exit ?? body)
    else if (statements.length) {
      const call = directOperation(doc, statements[0])
      if (call) add('behavior', (call.awaited ? 'Awaits the result of ' : 'Calls ') + call.name + '.', call.node)
    }
  }
  return insights
}
