import { callerExcerpts } from './callerSites'
import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import { completeBlock, maxBlockLength } from './completeBlock'
import type { Node, Tree } from './enclosing'
import { rustCalls } from './rustCalls'
import { rustImports } from './rustModules'
import { matchSummary } from './rustMatch'
import { rustFlow } from './rustFlow'
import { rustInsights } from './rustInsights'
import { nestedRustScope, rustFacts } from './rustFacts'
import { rememberRustSteps } from './rustWalkthrough'
import { rememberRustActions } from './rustActions'
import { rustRanges } from './rustRanges'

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
  const used = tree && !links && scope === 'SourceFile' ? rustImports(doc, tree, fn, identifier, body) : undefined
  const incoming = links?.incoming.get(fn.from)
  const evidence = rustFacts(doc, body, !!fn.getChild('async'), links?.targets)
  if (!evidence) return null
  let partial = evidence.partial || !!incoming?.partial || !!used?.partial
  function clipped(text: string, limit: number) {
    if (text.length > limit) partial = true
    return text.slice(0, limit).replace(/[\uD800-\uDBFF]$/, '').trim()
  }
  const name = clipped(doc.sliceString(identifier.from, identifier.to), 100)
  const signature = clipped(doc.sliceString(fn.from, body.from).trim(), 320)
  const endLine = doc.lineAt(fn.to - 1).number
  const { sourceRanges, rangesPartial, notes } = rustRanges(doc, root, name, links?.definitions.get(fn.from))
  const documentation = notes?.text && clipped(notes.text, 800)
  partial ||= !!notes?.partial
  const flow = !partial && rustFlow(doc, body, rangesPartial)
  const result: BlockContext = {
    ...(used && { imports: used.imports }),
    ...(incoming && { callers: callerExcerpts(doc, incoming) }),
    ...(flow && { branchFlow: flow }),
    ...(!partial && rustInsights(doc, body, !rangesPartial && scope !== 'Block' && !!fn.getChild('async'))),
    name, kind: method ? 'method' : 'function', line: doc.lineAt(fn.from).number, endLine,
    signature, revision, ...(documentation ? { documentation } : {}),
    facts: evidence.facts, partial, sourceRanges, rangesPartial,
  }
  if (flow && flow.form === 'match' && !result.summary) {
    const summary = matchSummary(doc, body, flow)
    if (summary) result.summary = summary
  }
  rememberRustActions(result, doc, root, body)
  if (!partial && !rangesPartial && evidence.walkthrough.length) rememberRustSteps(result, doc, evidence.walkthrough)
  return result
}
