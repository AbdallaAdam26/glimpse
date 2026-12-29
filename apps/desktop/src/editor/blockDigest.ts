import { ensureSyntaxTree } from '@codemirror/language'
import type { EditorState, Text } from '@codemirror/state'
import { blockContext, type BlockContext } from './blockContext'
import { completeBlock, maxBlockLength } from './completeBlock'
import { digestCalls, type DigestCall } from './digestCalls'
import { digestImports } from './digestImports'
import { digestInsights, type DigestInsight } from './digestInsights'
import { contextBindings } from './contextBindings'
import { enclosing, type Node, type Tree } from './enclosing'
import { supportsContext } from './languages'
import { visitSymbols } from './outline'
import { pythonContext, pythonNavigation } from './pythonContext'
import { pythonTree } from './pythonStructure'
import { rustContext } from './rustContext'
import { rustTree } from './rustLanguage'

export type BlockDigest = {
  items: Array<{
    name: string
    line: number
    offset: number
    summary?: string
    insights?: DigestInsight[]
    calls?: DigestCall[]
    imports?: BlockContext['imports']
  }>
  partial: boolean
}

function reader(doc: Text, tree: Tree, path: string) {
  if (rustTree(tree)) return (name: Node) => {
    const fn = name.parent
    if (fn?.name === 'FunctionItem') return rustContext(doc, fn, 0, tree)
  }
  if (pythonTree(tree)) {
    const stub = /\.pyi$/i.test(path)
    const navigation = stub ? undefined : pythonNavigation(doc, tree, path)
    return (name: Node) => {
      const fn = name.parent
      if (fn?.name === 'FunctionDefinition') return pythonContext(doc, fn, 0, tree, stub, navigation)
    }
  }
  const bindings = contextBindings(doc, tree)
  return (name: Node) => {
    const owner = enclosing(tree, doc, name.from)
    if (owner?.name?.from === name.from) return blockContext(doc, owner, bindings, 0)
  }
}

type SummaryRanges = Map<number, { from: number, to: number }>

function* collect(state: EditorState, path: string, shared: Set<number>, ranges: SummaryRanges): Generator<void, BlockDigest | null> {
  const { doc } = state
  if (!supportsContext(path) || doc.length > maxBlockLength) return null
  const tree = ensureSyntaxTree(state, doc.length, 12)
  if (!tree || tree.length !== doc.length || !completeBlock(tree.topNode)) return null
  yield
  const digest: BlockDigest = { items: [], partial: false }
  const names: Node[] = []
  const boundaries = new Set<number>()
  visitSymbols(doc, tree, ({ kind, name, line, endLine }, offset, _end, identifier) => {
    if (boundaries.has(line)) shared.add(line)
    boundaries.add(line)
    boundaries.add(endLine)
    if (kind !== 'function' && kind !== 'method') return
    if (names.length >= 100 || name.length > 128 || /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(name)) {
      digest.partial = true
      return
    }
    digest.items.push({ name, line, offset })
    names.push(identifier)
  })
  if (!names.length) return digest
  yield
  const read = reader(doc, tree, path)
  for (const [index, name] of names.entries()) {
    yield
    const block = read(name)
    if (!block) continue
    const item = digest.items[index]
    if (block.summary) item.summary = block.summary.text
    if (block.partial || block.rangesPartial) {
      digest.partial = true
      continue
    }
    if (item.summary && !shared.has(item.line)) {
      const blocks = block.sourceRanges?.filter(range => range.kind === 'block')
      if (blocks?.length === 1) {
        const { from, to } = blocks[0]
        if (from >= 0 && from <= item.offset && item.offset < to && to <= doc.length) {
          ranges.set(item.offset, { from, to })
        }
      }
    }
    if (block.imports?.length) {
      const { imports, partial } = digestImports(doc, block, item.offset)
      if (imports.length) item.imports = imports
      digest.partial ||= partial
    }
    if (block.facts.length) {
      const { calls, partial } = digestCalls(doc, block, item.offset)
      if (calls.length) item.calls = calls
      digest.partial ||= partial
    }
    if (block.insights?.length) {
      const { insights, partial } = digestInsights(doc, block, item.offset)
      if (insights.length) item.insights = insights
      digest.partial ||= partial
    }
  }
  return digest
}

export function digestUpdates(path: string, publish: (digest: BlockDigest | null, shared: ReadonlySet<number>, ranges: SummaryRanges) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  function cancel() {
    clearTimeout(timer)
  }

  function refresh(state: EditorState) {
    cancel()
    const shared = new Set<number>()
    const ranges: SummaryRanges = new Map()
    const work = collect(state, path, shared, ranges)
    function batch() {
      const until = performance.now() + 6
      do {
        const result = work.next()
        if (result.done) return publish(result.value, shared, ranges)
      } while (performance.now() < until)
      timer = setTimeout(batch, 0)
    }
    timer = setTimeout(batch, 0)
  }
  return { refresh, cancel }
}
