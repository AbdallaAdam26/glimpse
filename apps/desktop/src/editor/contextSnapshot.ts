import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import { maxBlockLength } from './completeBlock'
import { sliceSource, type SourceRange } from './sourceRanges'

type Snapshot = Pick<BlockContext, 'revision' | 'name' | 'kind' | 'line' | 'signature'> & {
  path: string
  doc: Text
  range?: SourceRange
}

const snapshots = new WeakMap<BlockContext, Snapshot>()

export function rememberContext(block: BlockContext, path: string, doc: Text) {
  const range = block.sourceRanges?.find(item => item.kind === 'block')
  const { revision, name, kind, line, signature } = block
  snapshots.set(block, { path, doc, revision, name, kind, line, signature, range: range && { ...range } })
}

export function matchesSnapshot(block: BlockContext, path: string, doc: Text, required = false) {
  const saved = snapshots.get(block)
  if (!saved) return !required
  return saved.path === path && saved.revision === block.revision && saved.doc.eq(doc)
}

export function isolatedSource(path: string, text: string, block: BlockContext) {
  const saved = snapshots.get(block)
  if (!saved?.range || saved.path !== path || saved.revision !== block.revision ||
      typeof text !== 'string' || !Array.isArray(block.sourceRanges) || block.sourceRanges.length > 17) return
  if (block.line !== saved.line || block.kind !== saved.kind || block.signature !== saved.signature ||
      block.name !== saved.name) return
  const ranges = block.sourceRanges.filter(item => item?.kind === 'block')
  const range = ranges[0]
  const { from, to, line, endLine, label } = saved.range
  if (ranges.length !== 1 || range.from !== from || range.to !== to || range.line !== line ||
      range.endLine !== endLine || range.label !== label ||
      block.endLine !== endLine || to - from > maxBlockLength) return
  if (text.length > saved.doc.length + saved.doc.lines - 1 ||
      text.replace(/\r\n?/g, '\n') !== saved.doc.toString()) return
  const source = sliceSource(text, range)
  if (!source || /[\0\uD800-\uDFFF]/u.test(source)) return
  return { source, line }
}
