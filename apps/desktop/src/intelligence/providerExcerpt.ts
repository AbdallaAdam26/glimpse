import { callerExcerpt } from '../editor/callerSites'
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
  const excerpt = callerExcerpt(line, span.anchor - start)
  const prefix = excerpt.startsWith('…') ? 1 : 0
  const visible = excerpt.slice(prefix, excerpt.endsWith('…') ? -1 : undefined)
  if (!visible || /[\u2028\u2029]/u.test(line)) return { excerpt }
  const index = line.indexOf(visible)
  if (index < 0 || index !== line.lastIndexOf(visible)) return { excerpt }
  const origin = start + index
  if (span.anchor < origin || span.anchor >= origin + visible.length) return { excerpt }
  const from = prefix + Math.max(0, span.from - origin)
  const to = prefix + Math.min(visible.length, span.to - origin)
  return { excerpt, mark: { from, to } }
}
