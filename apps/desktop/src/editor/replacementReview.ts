import { isolateHistory } from '@codemirror/commands'
import { foldEffect } from '@codemirror/language'
import { searchPanelOpen, setSearchQuery } from '@codemirror/search'
import { StateEffect, StateField, Transaction } from '@codemirror/state'
import { EditorView, showPanel, type PanelConstructor } from '@codemirror/view'
import { replacementSamples } from './replacementSamples'
import { reviewPanel } from './replacementPanel'

const show = StateEffect.define<PanelConstructor | null>()

export const replacementReview = StateField.define<PanelConstructor | null>({
  create: () => null,
  update(value, tr) {
    if (tr.docChanged || tr.state.readOnly) return null
    for (const effect of tr.effects) {
      if (effect.is(show)) return effect.value
      if (effect.is(setSearchQuery) || effect.is(foldEffect)) return null
    }
    return value && searchPanelOpen(tr.startState) === searchPanelOpen(tr.state) ? value : null
  },
  provide: field => showPanel.from(field),
})

export function reviewReplacements(tr: Transaction, hidden: boolean) {
  const { changes } = tr
  const preview = replacementSamples(tr)
  if (preview.count === 1 && !hidden) return
  const total = preview.count + (preview.count === 1 ? ' replacement' : ' replacements')
  const message = hidden ? total + ' · Hidden code revealed' : total
  const panel: PanelConstructor = view => reviewPanel(view, message, preview, decision => {
    if (view.state.field(replacementReview) !== panel || view.state.readOnly) return
    if (decision === 'apply') {
      view.dispatch({
        changes, userEvent: 'input.replace', annotations: isolateHistory.of('full'),
        effects: EditorView.announce.of('Applied ' + total),
      })
    } else {
      view.dispatch({ effects: show.of(null), annotations: Transaction.addToHistory.of(false) })
    }
    if (decision !== 'invalidate') {
      const trigger = view.dom.querySelector<HTMLButtonElement>('.cm-search [name=replaceAll]')
      if (trigger) trigger.focus()
      else view.focus()
    }
  })
  return [show.of(panel), EditorView.announce.of(message)]
}
