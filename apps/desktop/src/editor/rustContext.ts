import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import { completeBlock, maxBlockLength } from './completeBlock'
import type { Node, Tree } from './enclosing'
import { rustCalls } from './rustCalls'
import { rustFlow } from './rustFlow'
import { rustInsights } from './rustInsights'
import { rustDocumentation } from './rustDocumentation'
import { nestedRustScope, rustFacts } from './rustFacts'
import type { SourceRange } from './sourceRanges'

export function rustAt(tree: Tree, doc: Text, head: number) {
  if (tree.length !== doc.length) return
  const line = doc.lineAt(head)
  const indent = doc.sliceString(line.from, Math.min(line.to, line.from + 512)).search(/\S/)
  const pos = Math.max(head, line.from + indent)
  let node: Node | null = tree.resolveInner(pos, pos === line.to ? -1 : 1)
  for (let depth = 0; node && depth < 128; node = node.parent, depth++) {
    if (node.name === 'FunctionItem') return node
    if (node.name === 'AttributeItem') {
      if (node.to - node.from > maxBlockLength) return
      return node.getChild('FunctionItem') ?? undefined
    }
    if (node.name !== 'Attribute' && node.name !== 'MetaItem' && nestedRustScope(node)) return
  }
}

function localFunction(block: Node) {
  let node = block.parent
  for (let depth = 0; node && depth < 128; depth++, node = node.parent) {
    if (node.name === 'FunctionItem') return true
    if (nestedRustScope(node)) return false
  }
  return false
}

export function rustContext(doc: Text, fn: Node, revision: number, tree?: Tree): BlockContext | null {
  const root = fn.parent?.name === 'AttributeItem' ? fn.parent : fn
  if (!completeBlock(root)) return null
  const parent = root.parent
  const scope = parent?.name === 'DeclarationList' ? parent.parent?.name : parent?.name
  const method = scope === 'ImplItem' || scope === 'TraitItem'
  if (!method && scope !== 'ModItem' && scope !== 'SourceFile' && scope !== 'Block') return null
  if (parent?.name === 'Block' && !localFunction(parent)) return null
  if (parent?.name === 'DeclarationList' && parent.lastChild?.name !== '}') return null
  const identifier = fn.getChild('BoundIdentifier')
  const body = fn.getChild('Block')
  if (!identifier || !body || body.firstChild?.name !== '{' || body.lastChild?.name !== '}') return null
  const links = tree && scope === 'SourceFile' ? rustCalls(doc, tree) : undefined
  const incoming = links?.incoming.get(fn.from)
  const evidence = rustFacts(doc, body, !!fn.getChild('async'), links?.targets)
  if (!evidence) return null
  let partial = evidence.partial || !!incoming?.partial
  function clipped(text: string, limit: number) {
    if (text.length > limit) partial = true
    return text.slice(0, limit).replace(/[\uD800-\uDBFF]$/, '').trim()
  }
  const name = clipped(doc.sliceString(identifier.from, identifier.to), 100)
  const signature = clipped(doc.sliceString(fn.from, body.from).trim(), 320)
  const endLine = doc.lineAt(fn.to - 1).number
  const sourceRanges: SourceRange[] = [{
    kind: 'block', label: name, from: root.from, to: root.to, line: doc.lineAt(root.from).number, endLine,
  }]
  const notes = rustDocumentation(doc, root)
  if (notes && !notes.partial) sourceRanges.push({
    kind: 'documentation', label: name, from: notes.from, to: notes.to,
    line: doc.lineAt(notes.from).number, endLine: doc.lineAt(notes.to - 1).number,
  })
  const documentation = notes?.text && clipped(notes.text, 800)
  partial ||= !!notes?.partial
  const flow = !partial && rustFlow(doc, body)
  return {
    ...(incoming && { callers: incoming.callers }),
    ...(flow && { branchFlow: flow }),
    ...(!partial && rustInsights(doc, body)),
    name, kind: method ? 'method' : 'function', line: doc.lineAt(fn.from).number, endLine,
    signature, revision, ...(documentation ? { documentation } : {}),
    facts: evidence.facts, partial, sourceRanges, rangesPartial: !!notes?.partial,
  }
}
