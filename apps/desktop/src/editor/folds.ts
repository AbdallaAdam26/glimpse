import { codeFolding, foldedRanges, foldEffect, syntaxTree, unfoldEffect } from '@codemirror/language'
import { EditorState, Transaction } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

const placeholders = codeFolding({
  preparePlaceholder: (state, range) =>
    state.doc.lineAt(range.to).number - state.doc.lineAt(range.from).number,
  placeholderDOM(view, reveal, count) {
    const button = document.createElement('button')
    button.className = 'glimpse-fold'
    button.type = 'button'
    const label = count === 1 ? '1 line' : count + ' lines'
    button.textContent = '··· ' + label
    button.setAttribute('aria-label', 'Reveal folded code, ' + label)
    button.onclick = event => {
      reveal(event)
      view.focus()
    }
    return button
  },
})

export const folding = [
  placeholders,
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

export function preview(state: EditorState) {
  const effects = []
  for (const iter = foldedRanges(state).iter(); iter.value; iter.next()) {
    effects.push(unfoldEffect.of({ from: iter.from, to: iter.to }))
  }
  syntaxTree(state).iterate({
    enter(node) {
      if (node.name !== 'Block' || !node.node.lastChild?.type.is('}')) return
      const parent = node.node.parent?.name
      if (!parent || !['FunctionDeclaration', 'FunctionExpression', 'ArrowFunction', 'MethodDeclaration'].includes(parent)) return
      const first = state.doc.lineAt(node.from).number
      const last = state.doc.lineAt(node.to).number
      if (last - first <= 4) return
      const from = state.doc.line(first + 2).to
      const to = state.doc.line(last - 2).to
      effects.push(foldEffect.of({ from, to }))
      return false
    },
  })
  return state.update({ effects })
}

export const reviewMessage = 'Hidden code revealed. Review the selection and repeat to edit.'

export function dispatchSafely(transactions: readonly Transaction[], view: EditorView) {
  for (const [index, tr] of transactions.entries()) {
    if (!tr.docChanged) continue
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
