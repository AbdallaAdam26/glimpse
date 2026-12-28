import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import { Compartment, Transaction } from '@codemirror/state'
import { keymap, type EditorView } from '@codemirror/view'
import { isRust, supportsReading } from './languages'
import { rustReader } from './rustLanguage'

const pairs = new Compartment()
const disabled = [] as const
const enabled = [closeBrackets(), keymap.of(closeBracketsKeymap)]
const rust = [enabled, rustReader.data.of({
  closeBrackets: { brackets: ['(', '[', '{', '"'], stringPrefixes: ['b', 'r', 'br'] },
})]

function settings(path: string, active: boolean) {
  if (!active || !supportsReading(path)) return disabled
  return isRust(path) ? rust : enabled
}

export function pairExtension(path: string, active: boolean) {
  return pairs.of(settings(path, active))
}

export function updatePairs(view: EditorView, path: string, active: boolean) {
  const extension = settings(path, active)
  if (pairs.get(view.state) === extension) return
  view.dispatch({
    effects: pairs.reconfigure(extension),
    annotations: Transaction.addToHistory.of(false),
  })
}
