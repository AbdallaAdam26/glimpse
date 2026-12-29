import type { Text } from '@codemirror/state'
import { isFunction, type Enclosing, type Node } from './enclosing'
import type { Bindings } from './contextBindings'
import type { BranchFlow } from './branchFlow'
import { defaultExpression, defaultSummary } from './defaultSummary'
import { conditionalSummary } from './conditionalSummary'
import { tryCatchSummary } from './tryCatchSummary'
import { objectReturn } from './objectReturn'
import { filterMap, methodChain } from './methodChain'
import { bindingFlow } from './bindingFlow'
import { multiGuardSummary, singleGuardCall } from './multiGuardSummary'
import { exitText, guardTest, resultText, simpleName } from './insightSyntax'

const unsupported = new Set([
  'ClassExpression', 'ClassDeclaration', 'AssignmentExpression', 'PostfixExpression',
  'SequenceExpression', 'YieldExpression', 'delete',
])

function supported({ fn, body }: Enclosing) {
  if (body.to - body.from > 4096 || fn.getChild('Star')) return false
  const asyncFunction = !!fn.getChild('async')
  const cursor = body.cursor()
  let count = 0
  let conditional = false
  let nestedArrow = false
  do {
    if (++count > 160 || cursor.type.isError || unsupported.has(cursor.name)) return false
    if (isFunction(cursor.node)) {
      if (nestedArrow || cursor.name !== 'ArrowFunction' || asyncFunction) return false
      nestedArrow = true
    }
    if (cursor.name === 'ConditionalExpression') {
      if (conditional) return false
      conditional = true
    }
    if (cursor.name === 'AwaitExpression' && !asyncFunction) return false
  } while (cursor.next() && cursor.from < body.to)
  return nestedArrow ? 'projection' : conditional ? 'conditional' : 'simple'
}

function expressionText(doc: Text, node: Node, returns: boolean): string | undefined {
  const awaited = node.name === 'AwaitExpression'
  const value = awaited ? node.getChild('Expression') : node
  if (!value) return
  if (value.name === 'CallExpression') {
    const name = simpleName(doc, value.firstChild)
    if (!name || value.getChild('?.')) return
    if (awaited) return (returns ? 'Awaits and returns the result of ' : 'Awaits the result of ') + name
    return (returns ? 'Returns the result of ' : 'Calls ') + name
  }
  if (awaited) {
    const name = simpleName(doc, value)
    if (name) return 'Awaits ' + name + (returns ? ' and returns its result' : '')
    return
  }
  if (!returns) return
  if (value.name === 'ParenthesizedExpression') {
    const inner = value.getChild('Expression')
    if (inner) return expressionText(doc, inner, true)
  }
  if (value.name === 'BinaryExpression' || value.name === 'UnaryExpression') {
    if (value.to - value.from > 56) return
    const text = doc.sliceString(value.from, value.to)
    if (/^[\w$.!<>=+*/%&|?() -]+$/.test(text) && !/\/[*\/]|\+\+|--/.test(text)) return 'Returns ' + text
    return
  }
  return resultText(doc, value)
}

function exit(doc: Text, node: Node) {
  if (node.name === 'Block') {
    const statements = node.getChildren('Statement')
    if (statements.length !== 1) return
    node = statements[0]
  }
  if (node.name === 'ThrowStatement') {
    const value = node.getChild('Expression')
    if (value && doc.lineAt(node.from).number === doc.lineAt(value.from).number) return exitText(doc, node)
  }
  if (node.name !== 'ReturnStatement') return
  const value = node.getChild('Expression')
  return value ? expressionText(doc, value, true) : 'Returns without a value'
}

function singleConst(node: Node) {
  return node.name === 'VariableDeclaration' && node.getChild('const') && !node.getChild(',') &&
    node.getChild('VariableDefinition')
}

function behavior(doc: Text, first: Node, next?: Node) {
  if (first.name === 'IfStatement') {
    const condition = guardTest(doc, first)
    const [yes, no] = first.getChildren('Statement')
    if (!condition || !yes || (no && next)) return
    const action = exit(doc, yes)
    if (!action) return
    const guard = action + ' when ' + condition
    const otherwise = no ?? next
    if (!otherwise) return guard
    const fallback = exit(doc, otherwise)
    if (fallback) return guard + ' and otherwise ' + fallback[0].toLowerCase() + fallback.slice(1)
  } else if (first.name === 'VariableDeclaration') {
    const name = singleConst(first)
    const value = first.getChild('Expression')
    const result = next?.getChild('Expression')
    if (name && value && next?.name === 'ReturnStatement' && result?.name === 'VariableName' &&
        doc.sliceString(name.from, name.to) === doc.sliceString(result.from, result.to)) return expressionText(doc, value, true)
  } else if (!next) {
    if (first.name !== 'ExpressionStatement') return exit(doc, first)
    const expression = first.getChild('Expression')
    if (expression) return expressionText(doc, expression, false)
  }
}

function returnedExpression(body: Node, statements: Node[] | null) {
  if (!statements) return body
  if (statements.length === 1 && statements[0].name === 'ReturnStatement') return statements[0].getChild('Expression')
}

type Sentence = { text: string, line: number }

export function blockSummary(doc: Text, block: Enclosing, bindings: Bindings, rangesPartial = false):
  { summary: Sentence, behaviors?: Sentence[], insight?: Sentence & { kind: 'strength' | 'tradeoff' },
    branchFlow?: BranchFlow } | undefined {
  const kind = supported(block)
  if (!kind) return
  const { body } = block
  const statements = body.name === 'Block' ? body.getChildren('Statement') : null
  const returned = returnedExpression(body, statements)
  if (!rangesPartial && returned && !block.fn.getChild('async')) {
    const summary = objectReturn(doc, returned, statements?.[0])
    if (summary) return { summary }
    const chain = filterMap(doc, returned)
    if (chain && chain.length < 120) {
      return { summary: { text: chain + '.', line: doc.lineAt(statements?.[0].from ?? body.from).number } }
    }
  }
  if (kind === 'projection') return
  if (kind === 'conditional') {
    if (rangesPartial || !returned) return
    return conditionalSummary(doc, returned, statements?.[0])
  }
  const fallback = defaultExpression(doc, returned)
  if (fallback) return rangesPartial ? undefined : defaultSummary(doc, fallback)
  if (statements?.length === 1 && statements[0].name === 'TryStatement') {
    return rangesPartial ? undefined : tryCatchSummary(doc, statements[0], block.fn.getChild('async') ? undefined : bindings)
  }
  let branchFlow
  if (!rangesPartial && statements && statements.length >= 3) {
    const multiple = multiGuardSummary(doc, block.fn, statements)
    if (multiple) return multiple
    if (singleGuardCall(doc, statements)) branchFlow = bindingFlow(doc, block.fn, statements)
  }
  if (statements?.[1]?.name === 'IfStatement' && singleConst(statements[0])) statements.shift()
  if (statements && (!statements.length || statements.length > 2)) return
  let text = statements ? behavior(doc, statements[0], statements[1]) : expressionText(doc, body, true)
  if (!text && returned && !rangesPartial && !block.fn.getChild('async')) text = methodChain(doc, returned)
  if (!text || text.length >= 120 || /[\r\n\u2028\u2029]/.test(text)) return
  return { ...(branchFlow && { branchFlow }), summary: { text: text + '.', line: doc.lineAt(statements?.[0].from ?? body.from).number } }
}
