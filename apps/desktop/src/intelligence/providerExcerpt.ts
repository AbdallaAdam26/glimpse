import { callerExcerptRange } from '../editor/callerSites'
import { explanationSource } from '../editor/explanationSource'
import type { BlockContext } from '../editor/blockContext'
import { citationSpan, type Explanation } from './explanation'

export type Preview = { excerpt: string; mark?: { from: number; to: number } }

export function providerExcerpt(path: string, text: string, block: BlockContext,
  explanation: Explanation, row: Explanation['summary']): Preview | undefined {
  const span = citationSpan(explanation, row)
  if (!span) return
  const snapshot = explanationSource(path, text, block)
  if (!snapshot || span.to > snapshot.source.length) return
  const { source } = snapshot
  const start = source.lastIndexOf('\n', span.anchor) + 1
  const end = source.indexOf('\n', span.anchor)
  const line = source.slice(start, end < 0 ? undefined : end)
  const range = callerExcerptRange(line, span.anchor - start)
  const { excerpt, prefix } = range
  if (/[\u2028\u2029]/u.test(line)) return { excerpt }
  const visibleStart = start + range.from
  const visibleEnd = start + range.to
  if (span.anchor < visibleStart || span.anchor >= visibleEnd) return { excerpt }
  const from = prefix + Math.max(0, span.from - visibleStart)
  const to = prefix + (Math.min(span.to, visibleEnd) - visibleStart)
  return { excerpt, mark: { from, to } }
}
