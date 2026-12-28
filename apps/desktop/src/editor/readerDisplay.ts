import { Compartment, Transaction, type Extension, type Text } from '@codemirror/state'
import { EditorView, highlightActiveLine, highlightTrailingWhitespace, highlightWhitespace, lineNumbers } from '@codemirror/view'
import { relativeNumbers } from './relativeNumbers'

export type ReaderDisplay = {
  wrap: boolean
  lineNumbers: 'absolute' | 'relative' | 'off'
  activeLine: boolean
  whitespace: 'off' | 'trailing' | 'all'
}

export const defaultDisplay: ReaderDisplay = {
  wrap: false, lineNumbers: 'absolute', activeLine: true, whitespace: 'off',
}

const numbers = { absolute: lineNumbers(), relative: relativeNumbers, off: [] }
const whitespace = { off: [], trailing: highlightTrailingWhitespace(), all: highlightWhitespace() }
const active = highlightActiveLine()
const disabled: Extension = []
const wrapping = new Compartment()
const gutter = new Compartment()
const highlight = new Compartment()
const spaces = new Compartment()

function settings(display: ReaderDisplay): [Compartment, Extension][] {
  return [
    [wrapping, display.wrap ? EditorView.lineWrapping : disabled],
    [gutter, numbers[display.lineNumbers]],
    [highlight, display.activeLine ? active : disabled],
    [spaces, whitespace[display.whitespace]],
  ]
}

export function displayExtensions(display = defaultDisplay) {
  return settings(display).map(([slot, extension]) => slot.of(extension))
}

const unwrapped = new WeakMap<EditorView, {
  doc: Text
  top: number
  head: number
  snapshot: ReturnType<EditorView['scrollSnapshot']>
}>()

function displayScroll(view: EditorView, wrap: boolean) {
  const snapshot = view.scrollSnapshot()
  if (wrap === (wrapping.get(view.state) === EditorView.lineWrapping)) return snapshot
  const { scrollTop, scrollLeft } = view.scrollDOM
  const block = view.lineBlockAtHeight(scrollTop)
  const top = block.from
  const { doc, selection } = view.state
  const { head } = selection.main
  const saved = unwrapped.get(view)
  unwrapped.delete(view)
  if (wrap && scrollLeft) unwrapped.set(view, { doc, top, head, snapshot })
  if (!wrap && saved?.doc === doc && saved.top === top && saved.head === head) return saved.snapshot
  if (!wrap && scrollTop - block.top >= view.defaultLineHeight) {
    return EditorView.scrollIntoView(top, { y: 'start', yMargin: 0 })
  }
  return snapshot
}

export function updateDisplay(view: EditorView, display = defaultDisplay) {
  const effects = settings(display)
    .filter(([slot, extension]) => slot.get(view.state) !== extension)
    .map(([slot, extension]) => slot.reconfigure(extension))
  if (effects.length) view.dispatch({
    effects: [...effects, displayScroll(view, display.wrap)],
    annotations: Transaction.addToHistory.of(false),
  })
}
