import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import { validInsightText } from './digestInsights'
import { digestEvidence } from './digestEvidence'

export type Row = { kind: 'strength' | 'tradeoff', text: string, line: number }

export function difference<T>(saved: T[], current: T[], key: (item: T) => string) {
  function unmatched(items: T[], other: T[]) {
    const counts = new Map<string, number>()
    for (const item of other) {
      const id = key(item)
      counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    return items.filter(item => {
      const id = key(item)
      const count = counts.get(id)
      if (!count) return true
      counts.set(id, count - 1)
      return false
    })
  }
  return { added: unmatched(current, saved), removed: unmatched(saved, current) }
}

function citedInsights(doc: Text, block: BlockContext) {
  const claims = block.insights ?? []
  if (claims.length > 32) return
  const range = block.sourceRanges?.find(item => item.kind === 'block')
  const locate = range && digestEvidence(doc, block, range.from)
  if (!locate) return
  const rows: Row[] = []
  for (const { kind, text, line } of claims) {
    if (kind !== 'strength' && kind !== 'tradeoff') continue
    if (!validInsightText(text) || locate(line) === undefined) return
    rows.push({ kind, text, line })
  }
  return rows
}

export function insightChanges(saved: BlockContext, before: Text, current: BlockContext, now: Text) {
  const priorRows = citedInsights(before, saved)
  const currentRows = citedInsights(now, current)
  if (!priorRows || !currentRows) return
  const changes = difference(priorRows, currentRows, row => row.kind + ':' + row.text)
  if (changes.added.length || changes.removed.length) return changes
}
