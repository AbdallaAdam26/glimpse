import { pythonImports } from './pythonImports'
import { pythonCallIndex } from './pythonCalls'
import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { Node, Tree } from './enclosing'
import { pythonFacts } from './pythonFacts'
import { bodyRange, docstring, pythonErrors } from './pythonStructure'
import { pythonFlow } from './pythonFlow'
import { pythonSummary } from './pythonSummary'

const maxLength = 128_000

export function pythonAt(tree: Tree, doc: Text, head: number) {
  const line = doc.lineAt(head)
  const indent = doc.sliceString(line.from, Math.min(line.to, line.from + 512)).search(/\S/)
  const pos = Math.max(head, line.from + indent)
  let node: Node | null = tree.resolveInner(pos, pos === line.to ? -1 : 1)
  for (let depth = 0; node && depth < 128; node = node.parent, depth++) {
    if (node.name === 'ClassDefinition' || node.name === 'LambdaExpression') return
    if (node.name === 'DecoratedStatement') {
      if (node.to - node.from > maxLength) return
      return node.getChild('FunctionDefinition') ?? undefined
    }
    if (node.name === 'FunctionDefinition') {
      if (pos < node.to || pos === line.to && line.from !== pos) return node
      return
    }
  }
}

function complete(root: Node) {
  if (root.to - root.from > maxLength) return false
  const cursor = root.cursor()
  let depth = 0
  for (let count = 0; count < 25_000; count++) {
    if (cursor.type.isError) return false
    if (cursor.firstChild()) {
      if (++depth > 128) return false
      continue
    }
    while (depth && !cursor.nextSibling()) {
      cursor.parent()
      depth--
    }
    if (!depth) return true
  }
  return false
}

export function pythonNavigation(doc: Text, tree: Tree, path: string) {
  return { calls: pythonCallIndex(doc, tree), imports: pythonImports(doc, tree, path) }
}

export function pythonContext(doc: Text, fn: Node, revision: number, tree: Tree, stub: boolean,
  navigation = stub ? undefined : pythonNavigation(doc, tree, '')): BlockContext | null {
  const root = fn.parent?.name === 'DecoratedStatement' ? fn.parent : fn
  if (!complete(root)) return null
  const identifier = fn.getChild('VariableName')
  const body = fn.getChild('Body')
  if (!identifier || !body) return null
  const range = bodyRange(doc, body)
  if (!range) return null
  let partial = false
  function excerpt(from: number, to: number, limit: number) {
    if (to - from > limit) partial = true
    return doc.sliceString(from, Math.min(to, from + limit)).replace(/[\uD800-\uDBFF]$/, '').trim()
  }

  const name = excerpt(identifier.from, identifier.to, 100)
  const signature = excerpt(fn.from, range.from, 320)
  const literal = docstring(body)
  const marker = literal && /^(?:r|u)?("""|'{3}|"|')/i.exec(doc.sliceString(literal.from, literal.from + 4))
  const documentation = literal && marker && excerpt(literal.from + marker[0].length, literal.to - marker[1].length, 800)
  const calls = navigation?.calls
  const incoming = calls?.incoming.get(fn.from)
  const evidence = pythonFacts(doc, body, excerpt, calls?.targets)
  if (evidence.awaited && !fn.getChild('async')) return null
  partial ||= evidence.partial || !!incoming?.partial
  const links = navigation?.imports.get(fn.from)
  const candidate = !partial && !stub ? pythonFlow(doc, body, marker ? literal : undefined) : undefined
  const flow = candidate && !pythonErrors(tree).malformed ? candidate : undefined
  const summary = !partial && !stub && !flow && pythonSummary(doc, fn, body, literal)
  const endLine = doc.lineAt(range.to - 1).number
  return {
    name, signature, revision, partial, facts: evidence.facts,
    kind: root.parent?.parent?.name === 'ClassDefinition' ? 'method' : 'function',
    line: doc.lineAt(fn.from).number, endLine,
    ...(documentation ? { documentation } : {}),
    ...(summary ? { summary } : {}),
    ...flow,
    ...(incoming ? { callers: incoming.callers } : {}),
    ...(links ? { imports: links.imports } : {}),
    sourceRanges: [{
      kind: 'block', label: name, from: root.from, to: range.to,
      line: doc.lineAt(root.from).number, endLine,
    }, ...(links?.ranges ?? [])],
    rangesPartial: links?.partial ?? false,
  }
}
