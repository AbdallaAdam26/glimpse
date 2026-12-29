import { Compartment, EditorState, Transaction, type Extension, type Text } from '@codemirror/state'
import { EditorView, ViewPlugin, highlightActiveLine, highlightActiveLineGutter, highlightTrailingWhitespace, highlightWhitespace, lineNumbers } from '@codemirror/view'
import { cursorStyles } from './cursorStyle'
import { isPython, isRust } from './languages'
import { sourceExtension } from './modulePaths'
import { relativeNumbers } from './relativeNumbers'

export type ReaderDisplay = {
  wrap: boolean
  cursorStyle?: 'wide' | 'underline'
  readingWidth?: 80 | 100 | 120
  lineNumbers: 'absolute' | 'relative' | 'off'
  activeLine: boolean
  whitespace: 'off' | 'trailing' | 'all'
  tabWidths?: Partial<Record<'default' | 'javascript' | 'typescript' | 'python' | 'rust', 2 | 4 | 8>>
}

export const defaultDisplay: ReaderDisplay = {
  wrap: false, lineNumbers: 'absolute', activeLine: true, whitespace: 'off',
}

const numbers = { absolute: lineNumbers(), relative: relativeNumbers, off: [] }
const whitespace = { off: [], trailing: highlightTrailingWhitespace(), all: highlightWhitespace() }
const active = [highlightActiveLine(), highlightActiveLineGutter()]
const disabled: Extension = []
const wrapping = new Compartment()
const measureViewport = ViewPlugin.define(view => {
  let width = 0
  let height = 0
  const observer = new ResizeObserver(([entry]) => {
    const previous = height
    const resized = entry.contentRect.width !== width
    width = entry.contentRect.width
    height = view.scrollDOM.clientHeight
    if (resized && view.lineWrapping) {
      view.requestMeasure()
      view.lineBlockAtHeight(view.scrollDOM.scrollTop)
    }
    if (!height || height >= previous) return
    const row = view.lineBlockAt(view.state.selection.main.head)
    const bottom = row.bottom + view.documentPadding.top - view.scrollDOM.scrollTop
    if (bottom > height && bottom <= previous && row.height <= height) {
      const margin = Math.min(view.documentPadding.bottom, height - row.height)
      view.scrollDOM.scrollTop += Math.ceil(bottom - height + margin)
    }
  })
  observer.observe(view.scrollDOM)
  return { destroy: () => observer.disconnect() }
})
const wrapped = EditorView.lineWrapping
const caret = new Compartment()
const viewport = new Compartment()
const gutter = new Compartment()
const highlight = new Compartment()
const spaces = new Compartment()
const tabs = new Compartment()
const widths = { 2: EditorState.tabSize.of(2), 4: EditorState.tabSize.of(4), 8: EditorState.tabSize.of(8) }

function columnLimit(columns: number) {
  return EditorView.theme({
    '.cm-scroller': {
      alignSelf: 'center',
      width: '100%',
      maxWidth: 'calc(' + columns + 'ch + 8px + var(--number-width, 0px) + var(--fold-width, 0px))',
      containerType: 'inline-size',
      '&:has(> .cm-gutters > .cm-lineNumbers)': { '--number-width': '4ch' },
      '&:has(> .cm-gutters > .cm-foldGutter)': { '--fold-width': '2ch' },
    },
  })
}

const limits = { 80: columnLimit(80), 100: columnLimit(100), 120: columnLimit(120) }

function tabLanguage(path: string) {
  if (isPython(path)) return 'python'
  if (isRust(path)) return 'rust'
  if (!sourceExtension.test(path)) return 'default'
  return /tsx?$/i.test(path) ? 'typescript' : 'javascript'
}

function settings(path: string, display: ReaderDisplay): [Compartment, Extension][] {
  const width = display.tabWidths?.[tabLanguage(path)] ?? display.tabWidths?.default ?? 4
  return [
    [tabs, widths[width]],
    [caret, display.cursorStyle ? cursorStyles[display.cursorStyle] : disabled],
    [viewport, display.readingWidth ? limits[display.readingWidth] : disabled],
    [wrapping, display.wrap ? wrapped : disabled],
    [gutter, numbers[display.lineNumbers]],
    [highlight, display.activeLine ? active : disabled],
    [spaces, whitespace[display.whitespace]],
  ]
}

export function displayExtensions(path: string, display = defaultDisplay) {
  return [measureViewport, ...settings(path, display).map(([slot, extension]) => slot.of(extension))]
}

const unwrapped = new WeakMap<EditorView, {
  doc: Text
  top: number
  head: number
  snapshot: ReturnType<EditorView['scrollSnapshot']>
}>()

function displayScroll(view: EditorView, wrap: boolean) {
  const snapshot = view.scrollSnapshot()
  if (wrap === (wrapping.get(view.state) === wrapped)) return snapshot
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

export function updateDisplay(view: EditorView, path: string, display = defaultDisplay) {
  const effects = settings(path, display)
    .filter(([slot, extension]) => slot.get(view.state) !== extension)
    .map(([slot, extension]) => slot.reconfigure(extension))
  if (effects.length) view.dispatch({
    effects: [...effects, displayScroll(view, display.wrap)],
    annotations: Transaction.addToHistory.of(false),
  })
}
