import type { BlockContext } from './blockContext'
import { callerExcerpt } from './callerSites'
import { explanationSource } from './explanationSource'

export function explanationEvidence(path: string, text: string, block: BlockContext, line: number): string | undefined {
  if (!Number.isSafeInteger(line) || line < 1 || !block || line > block.endLine) return
  const snapshot = explanationSource(path, text, block)
  if (!snapshot || line < snapshot.line) return
  const { source } = snapshot
  let start = 0
  for (let current = snapshot.line; current < line; current++) {
    const newline = source.indexOf('\n', start)
    if (newline < 0) return
    start = newline + 1
  }
  const end = source.indexOf('\n', start)
  const excerpt = source.slice(start, end < 0 ? undefined : end).trim()
  return excerpt ? callerExcerpt(excerpt) : undefined
}
