import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'
import { rustDocumentation } from './rustDocumentation'
import type { SourceRange } from './sourceRanges'

function sharedLine(doc: Text, fn: Node) {
  const { from: start, to: end } = doc.lineAt(fn.from)
  for (let prev = fn.prevSibling; prev && prev.to > start; prev = prev.prevSibling) {
    if (!prev.name.endsWith('Comment')) return true
  }
  for (let next = fn.nextSibling; next && next.from <= end; next = next.nextSibling) {
    if (!next.name.endsWith('Comment')) return true
  }
  return false
}

export function rustRanges(doc: Text, root: Node, name: string, definitions?: ReadonlySet<{ fn: Node, name: string }>) {
  const notes = rustDocumentation(doc, root)
  const sourceRanges: SourceRange[] = []
  let rangesPartial = !!notes?.partial
  let remaining = 65536

  function add(kind: SourceRange['kind'], label: string, { from, to }: { from: number, to: number }) {
    if (kind !== 'block') {
      if (to - from > Math.min(32768, remaining) || sourceRanges.some(r => from < r.to && to > r.from)) {
        rangesPartial = true
        return
      }
      remaining -= to - from
    }
    sourceRanges.push({ kind, label, from, to, line: doc.lineAt(from).number, endLine: doc.lineAt(to - 1).number })
  }

  add('block', name, root)
  if (notes && !notes.partial) add('documentation', name, notes)
  if (definitions?.size) {
    if (sharedLine(doc, root)) return { sourceRanges, rangesPartial: true, notes }
    for (const target of definitions) {
      if (sourceRanges.length >= 17) {
        rangesPartial = true
        break
      }
      if (sharedLine(doc, target.fn)) rangesPartial = true
      else add('definition', target.name, target.fn)
    }
  }
  return { sourceRanges, rangesPartial, notes }
}
