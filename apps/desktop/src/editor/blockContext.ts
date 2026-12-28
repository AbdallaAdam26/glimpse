import { contextImports } from './contextImports'
import type { Text } from '@codemirror/state'
import type { Bindings } from './contextBindings'
import type { Enclosing } from './enclosing'
import { sourceInsights } from './insights'
import { sourceFacts } from './contextFacts'

export type BlockContext = {
  name: string
  kind: string
  line: number
  endLine: number
  signature: string
  documentation?: string
  revision: number
  insights?: Array<{ kind: 'behavior' | 'strength' | 'tradeoff', text: string, line: number }>
  callers?: Array<{ name: string, line: number }>
  imports?: Array<{ specifier: string, imported: string, local: string, line: number }>
  facts: Array<{
    kind: 'call' | 'return' | 'throw' | 'guard' | 'await' | 'import'
    label: string
    line: number
    targetLine?: number
  }>
  partial: boolean
}

function documentation(doc: Text, block: Enclosing) {
  if (block.start !== block.declaration.from) return
  let prev = block.declaration.prevSibling
  if (!prev || doc.lineAt(block.start).number - doc.lineAt(prev.to).number > 1) return
  if (prev.name === 'BlockComment' && doc.sliceString(prev.from, prev.from + 3) === '/**') return prev
  if (prev.name !== 'LineComment') return
  const to = prev.to
  while (prev.prevSibling?.name === 'LineComment' && to - prev.from < 1024 &&
         doc.lineAt(prev.from).number === doc.lineAt(prev.prevSibling.to).number + 1) {
    prev = prev.prevSibling
  }
  const line = doc.lineAt(prev.from)
  if (!doc.sliceString(line.from, prev.from).trim()) return { from: prev.from, to }
}

export function blockContext(doc: Text, block: Enclosing, bindings: Bindings, revision: number): BlockContext | null {
  const { fn, start, body, kind, name, nameEnd } = block
  const evidence = sourceFacts(block, bindings)
  if (!evidence) return null
  let partial = evidence.partial
  function excerpt(from: number, to: number, limit: number) {
    if (to - from > limit) {
      partial = true
      to = from + limit
    }
    return doc.sliceString(from, to).replace(/[\uD800-\uDBFF]$/, '').trim()
  }

  const signature = excerpt(start, body.from, 320)
  const comment = documentation(doc, block)
  const notes = comment && excerpt(comment.from, comment.to, 800)
    .replace(/^\/\*\*|\*\/$/g, '').replace(/^\s*(?:\/\/\/?|\*) ?/gm, '').trim()
  const facts = evidence.ranges.map(({ from, to, ...fact }) => ({
    ...fact, line: doc.lineAt(from).number, label: excerpt(from, to, 100),
  }))

  const references = contextImports(doc, fn, bindings)
  const incoming = bindings.callers(block)
  const insights = evidence.partial ? [] : sourceInsights(doc, block, bindings, evidence.calls)
  return {
    ...(references.imports.length ? { imports: references.imports } : {}),
    ...(insights.length ? { insights } : {}),
    ...(incoming.callers.length ? { callers: incoming.callers } : {}),
    name: name ? excerpt(name.from, nameEnd ?? name.to, 100) : excerpt(start, body.from, 100),
    kind, line: doc.lineAt(start).number, endLine: doc.lineAt(fn.to - 1).number,
    signature, ...(notes ? { documentation: notes } : {}), revision,
    facts, partial: partial || incoming.partial || references.partial,
  }
}
