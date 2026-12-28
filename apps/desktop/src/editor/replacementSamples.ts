import { getSearchQuery } from '@codemirror/search'
import type { Text, Transaction } from '@codemirror/state'

function excerpt(doc: Text, from: number, to: number) {
  const text = doc.sliceString(from, Math.min(from + 120, to)).replace(/[\uD800-\uDBFF]$/, '')
  return { text, clipped: text.length < to - from }
}

export function replacementSamples(tr: Transaction) {
  const { startState, changes } = tr
  const samples: { line: number; before: ReturnType<typeof excerpt>; after: ReturnType<typeof excerpt> }[] = []
  let count = 0
  let deletions = false
  function record(from: number, to: number, start: number, end: number) {
    count++
    if (samples.length === 3) return
    samples.push({
      line: startState.doc.lineAt(from).number,
      before: excerpt(startState.doc, from, to),
      after: excerpt(tr.newDoc, start, end),
    })
  }
  changes.iterChangedRanges((from, to, start, end) => {
    if (start === end) deletions = true
    record(from, to, start, end)
  }, true)
  if (deletions) {
    const cursor = getSearchQuery(startState).getCursor(startState)
    count = samples.length = 0
    for (let match = cursor.next(); !match.done; match = cursor.next()) {
      const { from, to } = match.value
      if ('precise' in match.value && !match.value.precise) continue
      if (samples.length === 3) count++
      else record(from, to, changes.mapPos(from, -1), changes.mapPos(to, 1))
    }
  }
  return { count, samples }
}
