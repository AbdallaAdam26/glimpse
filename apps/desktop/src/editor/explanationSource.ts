import type { BlockContext } from './blockContext'
import { isolatedSource } from './contextSnapshot'

const maxBytes = 128 * 1024
const encoder = new TextEncoder()

export function explanationSource(path: string, text: string, block: BlockContext) {
  if (block.partial !== false || block.rangesPartial ||
      !Number.isSafeInteger(block.revision) || block.revision < 0) return
  const snapshot = isolatedSource(path, text, block)
  if (!snapshot) return
  const range = block.sourceRanges?.find(item => item?.kind === 'block')
  if (!range) return
  const { from, to, line } = range
  const source = snapshot.source.replace(/\r\n?/g, '\n')
  if (!Number.isSafeInteger(line) || line < 1 || line > from + 1 || source.length !== to - from ||
      !/[^\p{White_Space}\uFEFF]/u.test(source) || encoder.encode(source).length > maxBytes) return
  return { source, line, from, to, revision: block.revision }
}
