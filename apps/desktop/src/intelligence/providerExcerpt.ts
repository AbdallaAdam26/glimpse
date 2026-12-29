import { callerExcerpt } from '../editor/callerSites'
import { explanationSource } from '../editor/explanationSource'
import type { BlockContext } from '../editor/blockContext'
import { citationOffset, type Explanation } from './explanation'

export function providerExcerpt(path: string, text: string, block: BlockContext,
  explanation: Explanation, row: Explanation['summary']) {
  const offset = citationOffset(explanation, row)
  if (offset === undefined) return
  const snapshot = explanationSource(path, text, block)
  if (!snapshot || offset >= snapshot.source.length) return
  const { source } = snapshot
  const start = source.lastIndexOf('\n', offset) + 1
  const end = source.indexOf('\n', offset)
  return callerExcerpt(source.slice(start, end < 0 ? undefined : end), offset - start)
}
