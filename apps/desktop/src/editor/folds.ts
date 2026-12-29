import { readingProgress } from './readingProgress'
import { foldGutter, foldedRanges, unfoldEffect } from '@codemirror/language'
import { EditorState, Transaction } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

import { placeholders, refreshLabels } from './placeholders'
import { replacementReview, reviewReplacements } from './replacementReview'

export function unfoldIntersecting(state: EditorState, ranges: readonly { from: number, to: number }[]) {
  const effects: ReturnType<typeof unfoldEffect.of>[] = []
  const folds = foldedRanges(state)
  for (const range of ranges) {
    folds.between(range.from, range.to, (from, to) => {
      if (from < range.to && to > range.from) effects.push(unfoldEffect.of({ from, to }))
    })
  }
  return effects
}

export const folding = [
  placeholders, refreshLabels, readingProgress,
  foldGutter({
    markerDOM(open) {
      const marker = document.createElement('span')
      marker.textContent = open ? '▾' : '▸'
      marker.title = open ? 'Fold line' : 'Unfold line'
      marker.toggleAttribute('data-folded', !open)
      return marker
    },
  }),
  EditorState.transactionExtender.of(tr => {
    if (!tr.isUserEvent('select.search') || tr.docChanged) return null
    const effects = unfoldIntersecting(tr.startState, tr.newSelection.ranges)
    return { effects }
  }),
]

export const reviewMessage = 'Hidden code revealed. Review the selection and repeat to edit.'

export function dispatchSafely(transactions: readonly Transaction[], view: EditorView) {
  for (const [index, tr] of transactions.entries()) {
    if (!tr.docChanged) continue
    if (view.state.readOnly || tr.startState.readOnly) return
    const folds = foldedRanges(tr.startState)
    const replaceAll = tr.isUserEvent('input.replace.all')
    if (replaceAll && tr.startState.field(replacementReview, false)) {
      view.dom.querySelector<HTMLButtonElement>('.glimpse-replacements button')?.focus()
      return
    }
    if (!folds.size && !replaceAll) continue
    const hits = new Map<string, { from: number, to: number }>()
    if (folds.size) {
      const check = (a: number, b: number) => folds.between(a, b, (from, to) => {
        if (a < to && b > from) hits.set(from + ':' + to, { from, to })
      })
      tr.changes.iterChangedRanges(check)
      if (tr.isUserEvent('input.type')) {
        for (const range of tr.startState.selection.ranges) {
          if (!range.empty) check(range.from, range.to)
        }
      }
    }
    const affected = [...hits.values()]
    const preview = replaceAll ? reviewReplacements(tr, affected.length > 0) : undefined
    if (affected.length || preview) {
      const reveal = tr.startState.update({
        effects: [
          ...affected.map(range => unfoldEffect.of(range)),
          ...(preview ?? [EditorView.announce.of(reviewMessage)]),
          ...(affected.length ? [EditorView.scrollIntoView(affected[0].from, { y: 'nearest' })] : []),
        ],
        annotations: Transaction.addToHistory.of(false),
      })
      view.update([...transactions.slice(0, index), reveal])
      return
    }
  }
  view.update(transactions)
}
