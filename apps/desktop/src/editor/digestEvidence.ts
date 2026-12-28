import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'

export function digestEvidence(doc: Text, block: BlockContext, declaration: number) {
  const ranges = block.sourceRanges?.filter(range => range.kind === 'block')
  const range = ranges?.[0]
  if (block.partial !== false || block.rangesPartial || !range || ranges.length !== 1 ||
      !Number.isSafeInteger(declaration) || !Number.isSafeInteger(range.from) || !Number.isSafeInteger(range.to) ||
      range.from < 0 || range.to > doc.length || declaration < range.from || declaration >= range.to) return

  return (line: number, site?: { from: number, to: number }) => {
    if (!Number.isSafeInteger(line) || line < block.line || line > block.endLine || line < 1 || line > doc.lines) return
    const row = doc.line(line)
    const from = Math.max(row.from, range.from)
    const to = Math.min(row.to, range.to)
    if (site) return site.from >= from && site.from < site.to && site.to <= to ? site.from : undefined
    const indent = from < to ? doc.sliceString(from, to).search(/\S/) : -1
    if (indent >= 0) return declaration >= from && declaration < to ? declaration : from + indent
  }
}
