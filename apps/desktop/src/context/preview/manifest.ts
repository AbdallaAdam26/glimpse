import type { BlockContext } from '../../editor/blockContext'
import { sliceSource, type SourceRange } from '../../editor/sourceRanges'

export const reasons = {
  block: 'Selected block',
  documentation: 'Attached documentation',
  import: 'Referenced import',
  definition: 'Local definition',
}

export type Entry = SourceRange & { source: string; bytes: number }

const encoder = new TextEncoder()

function splitsPair(text: string, at: number) {
  return /[\uD800-\uDBFF]/.test(text.charAt(at - 1)) && /[\uDC00-\uDFFF]/.test(text.charAt(at))
}

export function manifest(text: string, block: BlockContext) {
  const ranges = block.sourceRanges ?? []
  const primary = ranges.filter(range => range.kind === 'block')
  if (primary.length !== 1 || primary[0].line !== block.line || primary[0].endLine !== block.endLine) return null

  const normalized = text.replace(/\r\n?/g, '\n')
  let line = 1
  let nextBreak = normalized.indexOf('\n')
  function lineAt(offset: number) {
    while (nextBreak !== -1 && nextBreak < offset) {
      nextBreak = normalized.indexOf('\n', nextBreak + 1)
      line++
    }
    return line
  }

  const entries: Entry[] = []
  for (const range of [...ranges].sort((a, b) => a.from - b.from)) {
    const { from, to } = range
    if (!Object.hasOwn(reasons, range.kind) || !Number.isSafeInteger(from) || !Number.isSafeInteger(to) ||
        from < (entries.at(-1)?.to ?? 0) || from >= to || to > normalized.length ||
        splitsPair(normalized, from) || splitsPair(normalized, to) ||
        lineAt(from) !== range.line || lineAt(to - 1) !== range.endLine) return null
    if (range.kind === 'block' && block.signature && !normalized.slice(from, to).startsWith(block.signature)) return null
    const source = sliceSource(text, range)
    if (!source || source.replace(/\r\n?/g, '\n') !== normalized.slice(from, to)) return null
    entries.push({ ...range, source, bytes: encoder.encode(source).length })
  }
  return { entries, primary: entries.find(entry => entry.kind === 'block')! }
}

export function selection(entries: Entry[], included: Set<number>) {
  const chosen = entries.filter(entry => entry.kind === 'block' || included.has(entry.from))
  const source = chosen.map(entry => entry.source).join('\n\n')
  const bytes = chosen.reduce((total, entry) => total + entry.bytes, 0) + 2 * (chosen.length - 1)
  return { source, bytes, omitted: entries.length - chosen.length }
}
