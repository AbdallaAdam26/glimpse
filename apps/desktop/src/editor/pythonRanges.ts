import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'
import { bodyRange } from './pythonStructure'
import type { SourceRange } from './sourceRanges'

type Imports = { ranges: SourceRange[], partial: boolean }

export function pythonRanges(doc: Text, block: SourceRange, imports?: Imports, definitions?: ReadonlyMap<string, Node>) {
  const sourceRanges = [block, ...(imports?.ranges ?? [])]
  let rangesPartial = imports?.partial ?? false
  if (!definitions) return { sourceRanges, rangesPartial }
  let remaining = 65536
  for (const range of imports?.ranges ?? []) remaining -= range.to - range.from

  for (const [label, fn] of definitions) {
    if (sourceRanges.length >= 17) {
      rangesPartial = true
      break
    }
    const body = fn.getChild('Body')
    const range = body && bodyRange(doc, body)
    const from = fn.from
    if (!range || range.to - from > Math.min(32768, remaining) ||
        sourceRanges.some(r => from < r.to && range.to > r.from)) {
      rangesPartial = true
      continue
    }
    const { to } = range
    remaining -= to - from
    sourceRanges.push({ kind: 'definition', label, from, to, line: doc.lineAt(from).number, endLine: doc.lineAt(to - 1).number })
  }
  return { sourceRanges, rangesPartial }
}
