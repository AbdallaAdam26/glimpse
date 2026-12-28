import { isPython } from '../../editor/languages'
import { matchesRustAttribute } from './rustAttribute'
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

function matchesDeclaration(source: string, range: SourceRange, block: BlockContext, filename: string) {
  if (/\.rs$/i.test(filename) && source.startsWith('#')) return matchesRustAttribute(source, range.line, block)
  if (range.line === block.line) return !block.signature || source.startsWith(block.signature)
  if (!isPython(filename) || !source.startsWith('@') || !block.signature || !Number.isInteger(block.line) ||
      block.line < range.line || block.line > range.endLine) return false
  let start = 0
  for (let line = range.line; line < block.line; line++) {
    const newline = source.indexOf('\n', start)
    if (newline < 0) return false
    start = newline + 1
  }
  while (source[start] === ' ' || source[start] === '\t') start++
  return source.startsWith(block.signature, start)
}

export function manifest(text: string, block: BlockContext, filename = '') {
  const ranges = block.sourceRanges ?? []
  const primary = ranges.filter(range => range.kind === 'block')
  if (primary.length !== 1 || primary[0].endLine !== block.endLine) return null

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
    if (range.kind === 'block' && !matchesDeclaration(normalized.slice(from, to), range, block, filename)) return null
    const source = sliceSource(text, range)
    if (!source || source.replace(/\r\n?/g, '\n') !== normalized.slice(from, to)) return null
    entries.push({ ...range, source, bytes: encoder.encode(source).length })
  }
  return { entries, primary: entries.find(entry => entry.kind === 'block')! }
}

export function selection(entries: Entry[], included: Set<number>) {
  const chosen = entries.filter(entry => entry.kind === 'block' || included.has(entry.from))
  const source = chosen.map(entry => entry.source).join('\n\n')
  return { source, omitted: entries.length - chosen.length }
}
