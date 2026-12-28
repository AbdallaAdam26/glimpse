import type { Text } from '@codemirror/state'
import type { Bindings } from './contextBindings'
import type { contextReferences } from './contextReferences'
import { describe, type Enclosing } from './enclosing'
import type { SourceRange } from './sourceRanges'

type Span = { from: number, to: number }

export function contextRanges(
  doc: Text, block: Enclosing, name: string, comment: Span | undefined,
  bindings: Bindings, references: ReturnType<typeof contextReferences>,
) {
  if (bindings.invalid) return { rangesPartial: true }
  const sourceRanges: SourceRange[] = []
  let rangesPartial = references.rangesPartial || bindings.unsafe || bindings.partial
  let remaining = 65536

  function add(kind: SourceRange['kind'], label: string, from: number, to: number) {
    if (from < 0 || to <= from || to > doc.length) return
    if (sourceRanges.some(range => from < range.to && to > range.from)) return
    if (kind !== 'block') {
      if (to - from > Math.min(32768, remaining)) {
        rangesPartial = true
        return
      }
      remaining -= to - from
    }
    sourceRanges.push({ kind, label, from, to, line: doc.lineAt(from).number, endLine: doc.lineAt(to - 1).number })
  }

  add('block', name, block.start, block.end)
  if (!sourceRanges.length) return { rangesPartial: true }
  if (comment) add('documentation', name, comment.from, comment.to)
  for (const support of references.supports.values()) {
    const { node, name } = support
    if (node.name === 'ImportDeclaration') add('import', name, node.from, node.to)
    else {
      const target = describe(node)
      if (target) add('definition', name, target.start, target.end)
    }
  }
  return { sourceRanges, rangesPartial }
}
