import { foldedRanges, foldState } from '@codemirror/language'
import { StateEffect, StateField, Transaction } from '@codemirror/state'
import { Decoration, EditorView } from '@codemirror/view'

const show = StateEffect.define<number>()
const mark = Decoration.line({ class: 'cm-evidenceLine' })

export const evidenceField = StateField.define<number>({
  create: () => 0,
  update(line, tr) {
    if (tr.docChanged) return 0
    for (const effect of tr.effects) if (effect.is(show)) return effect.value
    return line
  },
  provide: field => EditorView.decorations.compute([field, foldState], state => {
    const line = state.field(field)
    if (!line) return Decoration.none
    const { from, to } = state.doc.line(line)
    let hidden = false
    foldedRanges(state).between(from, from, (start, end) => {
      if (start < from || end >= to) hidden = true
    })
    return hidden ? Decoration.none : Decoration.set([mark.range(from)])
  }),
})

export function updateEvidence(view: EditorView, line = 0) {
  const next = Number.isSafeInteger(line) && line > 0 && line <= view.state.doc.lines ? line : 0
  if (next !== view.state.field(evidenceField)) view.dispatch({
    effects: show.of(next),
    annotations: Transaction.addToHistory.of(false),
  })
}
