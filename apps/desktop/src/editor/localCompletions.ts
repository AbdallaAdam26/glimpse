import {
  autocompletion, closeCompletion, completionKeymap, completionStatus, insertCompletionText,
  pickedCompletion, startCompletion, type CompletionContext, type CompletionResult,
} from '@codemirror/autocomplete'
import { isolateHistory } from '@codemirror/commands'
import { foldedRanges } from '@codemirror/language'
import { Compartment, EditorState, Prec, Transaction } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { completionRange, localSymbols } from './localSymbols'

const slot = new Compartment()
const disabled = [] as const

function fileSymbols({ explicit, state, view }: CompletionContext): CompletionResult | null {
  if (!explicit || !view?.hasFocus || view.composing) return null
  const range = completionRange(state)
  if (!range) return null
  const names = localSymbols(state, range.prefix)
  if (!names.length) return null
  return {
    from: range.from, to: range.to, filter: false, map: () => null,
    options: names.map(label => ({
      label, detail: 'File symbol',
      apply(editor, item, from, to) {
        const current = completionRange(editor.state)
        if (!editor.hasFocus || editor.composing || editor.state.doc !== state.doc ||
            current?.from !== from || current.to !== to) {
          closeCompletion(editor)
          return
        }
        editor.dispatch({
          ...insertCompletionText(editor.state, item.label, from, to),
          annotations: [pickedCompletion.of(item), isolateHistory.of('full')],
        })
      },
    })),
  }
}

export function completeSymbol(view: EditorView) {
  if (slot.get(view.state) !== enabled || view.composing || !completionRange(view.state)) return false
  view.focus()
  return startCompletion(view)
}

const enabled = [
  EditorState.phrases.of({ Completions: 'File symbols' }),
  autocompletion({
    override: [fileSymbols], activateOnTyping: false, defaultKeymap: false, interactionDelay: 0, icons: false,
  }),
  EditorView.domEventHandlers({
    keydown(event, view) {
      if (event.key !== ' ' || !event.ctrlKey || event.shiftKey || event.altKey || event.metaKey ||
          event.isComposing || event.keyCode === 229 || event.repeat) return false
      return completeSymbol(view)
    },
  }),
  Prec.highest(keymap.of(completionKeymap.filter(binding => binding.run !== startCompletion))),
  EditorView.updateListener.of(update => {
    if (!completionStatus(update.state)) return
    if (update.docChanged || update.selectionSet || foldedRanges(update.startState) !== foldedRanges(update.state)) {
      queueMicrotask(() => closeCompletion(update.view))
    }
  }),
]

export function completionExtension(active: boolean) {
  return slot.of(active ? enabled : disabled)
}

export function updateCompletions(view: EditorView, active: boolean) {
  const next = active ? enabled : disabled
  if (slot.get(view.state) === next) return
  closeCompletion(view)
  view.dispatch({ effects: slot.reconfigure(next), annotations: Transaction.addToHistory.of(false) })
}
