import { rememberLoops } from './walkthroughLoops'
import { locatedFact } from './callSite'
import { callerExcerpts } from './callerSites'
import type { SourceRange } from './sourceRanges'
import { contextRanges } from './contextRanges'
import { contextReferences } from './contextReferences'
import type { Text } from '@codemirror/state'
import type { Bindings } from './contextBindings'
import type { Enclosing, Node } from './enclosing'
import { sourceInsights } from './insights'
import { branchFlow, type BranchFlow } from './branchFlow'
import { switchExplanation } from './switchExplanation'
import { blockSummary } from './blockSummary'
import { rememberJsExceptions } from './jsExceptionSteps'
import { rememberDefaults } from './walkthroughDefaults'
import { sourceFacts } from './contextFacts'

export type BlockContext = {
  name: string
  kind: string
  line: number
  endLine: number
  signature: string
  documentation?: string
  revision: number
  summary?: { text: string; line: number }
  branchFlow?: BranchFlow
  sourceRanges?: SourceRange[]
  rangesPartial?: boolean
  insights?: Array<{ kind: 'behavior' | 'strength' | 'tradeoff', text: string, line: number }>
  callers?: Array<{ name: string, line: number, excerpt?: string }>
  imports?: Array<{ specifier: string, imported: string, local: string, line: number }>
  facts: Array<{
    kind: 'call' | 'return' | 'throw' | 'guard' | 'await' | 'import'
    label: string
    line: number
    targetLine?: number
    targetOffset?: number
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
  while (prev.prevSibling?.name === 'LineComment' &&
         doc.lineAt(prev.from).number === doc.lineAt(prev.prevSibling.to).number + 1) {
    const before: Node = prev.prevSibling
    if (doc.sliceString(doc.lineAt(before.from).from, before.from).trim()) break
    prev = before
  }
  const line = doc.lineAt(prev.from)
  if (!doc.sliceString(line.from, prev.from).trim()) return { from: prev.from, to }
}

export function blockContext(doc: Text, block: Enclosing, bindings: Bindings, revision: number): BlockContext | null {
  const { start, body, kind, name, nameEnd } = block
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
  const facts = evidence.ranges.map(({ from, to, nameEnd, ...fact }) => locatedFact({
    ...fact, line: doc.lineAt(from).number, label: excerpt(from, to, 100),
  }, from, nameEnd ?? to))

  const label = name ? excerpt(name.from, nameEnd ?? name.to, 100) : excerpt(start, body.from, 100)
  const references = contextReferences(doc, block, bindings)
  const incoming = bindings.callers(block)
  partial ||= incoming.partial || references.partial
  const complete = !partial && !bindings.invalid
  const ranges = contextRanges(doc, block, label, comment, bindings, references)
  const insights = evidence.partial ? [] : sourceInsights(doc, block, bindings, evidence.calls, complete && !ranges.rangesPartial)
  const description = complete ? blockSummary(doc, block, bindings, ranges.rangesPartial) : undefined
  const flow = description?.branchFlow ?? (complete && branchFlow(doc, block, ranges.rangesPartial))
  const switchDetails = flow ? switchExplanation(doc, block, flow) : undefined
  const summary = description?.summary ?? switchDetails?.summary
  if (description?.insight) insights.push(description.insight)
  if (switchDetails) insights.push(...switchDetails.insights)
  for (const row of description?.behaviors ?? []) insights.push({ kind: 'behavior', ...row })
  const result: BlockContext = {
    ...(flow ? { branchFlow: flow } : {}),
    ...(summary && { summary }),
    ...ranges,
    ...(references.imports.length ? { imports: references.imports } : {}),
    ...(insights.length ? { insights } : {}),
    ...(incoming.callers.length ? { callers: callerExcerpts(doc, incoming) } : {}),
    name: label,
    kind, line: doc.lineAt(start).number, endLine: doc.lineAt(block.end - 1).number,
    signature, ...(notes ? { documentation: notes } : {}), revision,
    facts, partial,
  }
  if (complete && !ranges.rangesPartial && evidence.loops.length) rememberLoops(result, doc, evidence.loops)
  if (complete && evidence.tries.length) rememberJsExceptions(result, doc, evidence.tries)
  if (complete && evidence.operators.length) rememberDefaults(result, doc, evidence.operators)
  return result
}
