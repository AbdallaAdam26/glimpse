import type { Text } from '@codemirror/state'
import { flowPosition, type BranchFlow } from './branchFlow'
import type { Node } from './enclosing'
import { methodChain } from './methodChain'
import { simplePythonName } from './pythonBindings'
import { pythonTrySummary } from './pythonTrySummary'
import { pythonMatch } from './pythonMatch'
import { pythonConditional } from './pythonConditional'
import { guardNotes } from './pythonGuardNotes'

const unsupported = new Set([
  'ConditionalExpression', 'NamedExpression', 'LambdaExpression', 'AwaitExpression',
  'YieldExpression', 'Ellipsis', 'for', 'Comment', 'FormatString', 'StatementGroup',
])

function label(doc: Text, node: Node) {
  if (node.to - node.from > 100) return
  const text = doc.sliceString(node.from, node.to)
  if (!text || /[\n\r\u2028\u2029]/.test(text)) return
  let count = 0
  let complex = false
  node.cursor().iterate(ref => {
    if (++count > 48 || ref.type.isError || unsupported.has(ref.name)) complex = true
    if (complex) return false
  })
  if (!complex) return text
}

function children(node: Node, literal?: Node) {
  const items: Node[] = []
  for (let item = node.firstChild; item; item = item.nextSibling) {
    if (item.name !== 'Comment' && item.name !== ':' && item.from !== literal?.from) items.push(item)
  }
  return items
}

function exit(doc: Text, node: Node): BranchFlow['fallback'] | undefined {
  const kind = node.name === 'ReturnStatement' ? 'return' : 'throw'
  const value = node.firstChild?.nextSibling
  if (kind === 'throw' && (node.name !== 'RaiseStatement' || !value)) return
  if (value?.nextSibling) return
  const text = label(doc, node)
  if (text) return { kind, label: text, ...flowPosition(doc, node) }
}

function returnedChain(doc: Text, statement: Node) {
  const value = statement.firstChild?.nextSibling
  const fn = statement.parent?.parent
  if (!value || value.nextSibling || fn?.name !== 'FunctionDefinition' || fn.getChild('async')) return
  const text = methodChain(doc, value, simplePythonName)
  if (text && text.length < 120) return { summary: { text: text + '.', line: doc.lineAt(statement.from).number } }
}

export function pythonFlow(doc: Text, body: Node, literal?: Node, rangesPartial = false) {
  if (body.to - body.from > 4096) return
  const items = children(body, literal)
  if (!rangesPartial && items.length === 1) {
    if (items[0].name === 'ReturnStatement') return pythonConditional(doc, items[0]) ?? returnedChain(doc, items[0])
    if (items[0].name === 'MatchStatement') return pythonMatch(doc, items[0], exit)
    if (items[0].name === 'TryStatement') return pythonTrySummary(doc, items[0])
  }
  if (items[0]?.name !== 'IfStatement' || items.length > 5) return
  const guards: BranchFlow['guards'] = []
  let firstExit: Node | undefined
  let last: Node | undefined
  for (const item of items) {
    if (last) return
    if (item.name !== 'IfStatement') {
      last = item
      continue
    }
    const parts = children(item)
    for (let i = 0; i < parts.length;) {
      const keyword = parts[i++]
      const otherwise = keyword.name === 'else'
      const predicate = otherwise ? undefined : parts[i++]
      const suite = parts[i++]
      if (suite?.name !== 'Body') return
      const statements = children(suite)
      if (statements.length !== 1) return
      const statement = statements[0]
      if (otherwise) {
        if (i !== parts.length) return
        last = statement
        break
      }
      if (!predicate || guards.length >= 4 || (keyword.name !== 'if' && keyword.name !== 'elif')) return
      const line = doc.lineAt(keyword.from)
      if (suite.from > line.to) return
      const condition = label(doc, predicate)
      const result = exit(doc, statement)
      if (!condition || !result) return
      firstExit ??= statement
      guards.push({ condition, ...flowPosition(doc, keyword, predicate), exit: result })
    }
  }
  if (!firstExit || !last) return
  const fallback = exit(doc, last)
  if (!fallback) return
  const branchFlow = { guards, fallback }
  return { branchFlow, ...guardNotes(doc, branchFlow, firstExit, last) }
}
