import { foldedRanges, unfoldEffect } from '@codemirror/language'
import { EditorState, Transaction } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

import { placeholders, refreshLabels } from './placeholders'

export const folding = [
  placeholders, refreshLabels,
  EditorState.transactionExtender.of(tr => {
    if (!tr.isUserEvent('select.search') || tr.docChanged) return null
    const effects: ReturnType<typeof unfoldEffect.of>[] = []
    const folds = foldedRanges(tr.startState)
    for (const range of tr.newSelection.ranges) {
      folds.between(range.from, range.to, (from, to) => {
        if (from < range.to && to > range.from) effects.push(unfoldEffect.of({ from, to }))
      })
    }
    return { effects }
  }),
]

export const reviewMessage = 'Hidden code revealed. Review the selection and repeat to edit.'

export function dispatchSafely(transactions: readonly Transaction[], view: EditorView) {
  for (const [index, tr] of transactions.entries()) {
    if (!tr.docChanged) continue
    if (view.state.readOnly || tr.startState.readOnly) return
    const folds = foldedRanges(tr.startState)
    if (!folds.size) continue
    const hits = new Map<string, { from: number, to: number }>()
    tr.changes.iterChangedRanges((a, b) => {
      folds.between(a, b, (from, to) => {
        if (a < to && b > from) hits.set(from + ':' + to, { from, to })
      })
    })
    const affected = [...hits.values()]
    if (affected.length) {
      const reveal = tr.startState.update({
        effects: [
          ...affected.map(range => unfoldEffect.of(range)),
          EditorView.announce.of(reviewMessage),
          EditorView.scrollIntoView(affected[0].from, { y: 'nearest' }),
        ],
        annotations: Transaction.addToHistory.of(false),
      })
      view.update([...transactions.slice(0, index), reveal])
      return
    }
  }
  view.update(transactions)
}
