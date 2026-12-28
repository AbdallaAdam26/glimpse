import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { Node, Tree } from './enclosing'
import { pythonNames } from './pythonBindings'

type Incoming = { callers: NonNullable<BlockContext['callers']>; partial: boolean }

function implementation(fn: Node) {
  const body = fn.getChild('Body')
  for (let node = body?.firstChild?.nextSibling; node; node = node.nextSibling) {
    if (node.name === 'Comment') continue
    if (node.name === 'ExpressionStatement') {
      if (node.firstChild?.name === 'String') continue
      if (node.firstChild?.name === 'Ellipsis') return false
    }
    return true
  }
  return false
}

export function pythonCallSites(doc: Text, tree: Tree) {
  if (doc.length > 256000 || tree.length !== doc.length) return
  const candidates = new Map<string, number>()
  const definitions = new Map<string, { fn: Node; line: number; id: Node }>()
  let roots = 0
  for (let fn = tree.topNode.firstChild; fn; fn = fn.nextSibling) {
    if (++roots > 4096) return
    if (fn.name !== 'FunctionDefinition') continue
    const id = fn.getChild('VariableName')
    if (!id || id.to - id.from > 100 || !implementation(fn)) continue
    const name = doc.sliceString(id.from, id.to)
    if (name !== name.normalize('NFKC')) continue
    candidates.set(name, id.from)
    definitions.set(name, { fn, line: doc.lineAt(fn.from).number, id })
  }
  const names = pythonNames(doc, tree, candidates, 'calls')
  if (!names) return
  const references = names.references.filter(({ node }) => {
    const call = node.parent
    return call?.name === 'CallExpression' && call.firstChild?.from === node.from
  })
  return { definitions, references }
}

export function pythonCallIndex(doc: Text, tree: Tree) {
  const sites = pythonCallSites(doc, tree)
  if (!sites) return
  const targets = new Map<number, number>()
  const definitions = new Map<number, Map<string, Node>>()
  const incoming = new Map<number, Incoming>()
  for (const { name, node, owner } of sites.references) {
    if (!owner) continue
    const target = sites.definitions.get(name)!
    targets.set(node.from, target.line)
    if (owner.from !== target.fn.from) {
      const direct = definitions.get(owner.from) ?? new Map<string, Node>()
      direct.set(name, target.fn)
      definitions.set(owner.from, direct)
    }
    const id = owner.getChild('VariableName')
    if (!id || id.to - id.from > 100) continue
    const entry: Incoming = incoming.get(target.fn.from) ?? { callers: [], partial: false }
    const line = doc.lineAt(node.from).number
    if (entry.callers.at(-1)?.line === line) continue
    if (entry.callers.length === 12) entry.partial = true
    else entry.callers.push({ name: doc.sliceString(id.from, id.to), line })
    incoming.set(target.fn.from, entry)
  }
  return { targets, incoming, definitions }
}
