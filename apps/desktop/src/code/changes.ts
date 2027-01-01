import { Chunk, goToNextChunk, goToPreviousChunk, unifiedMergeView } from '@codemirror/merge'
import { Compartment, RangeSet, StateEffect, StateField, Text, type EditorState, type Range } from '@codemirror/state'
import { Decoration, EditorView, gutter, GutterMarker, WidgetType, showPanel, type DecorationSet } from '@codemirror/view'

/** The file as it was in the last commit, or nothing when there is nothing to compare with. */
export const setOriginal = StateEffect.define<string | null>()
type Changes = { original: Text | null; chunks: readonly Chunk[] }
export type ChangedLines = { line: number; to: number; kind: 'added' | 'changed' | 'removed' }

const limits = { scanLimit: 500, timeout: 80 }

export const changes = StateField.define<Changes>({
  create: () => ({ original: null, chunks: [] }),
  update(value, tr) {
    for (const effect of tr.effects) {
      if (!effect.is(setOriginal)) continue
      if (effect.value === null) return { original: null, chunks: [] }
      const original = Text.of(effect.value.split(/\r\n?|\n/))
      return { original, chunks: Chunk.build(original, tr.newDoc, limits) }
    }
    if (!tr.docChanged || !value.original) return value
    return { ...value, chunks: Chunk.updateB(value.chunks, value.original, tr.newDoc, tr.changes, limits) }
  },
})

export function changedLines(state: EditorState): ChangedLines[] {
  const { doc } = state
  return (state.field(changes, false)?.chunks ?? []).map(({ fromA, toA, fromB, toB, endB }) => {
    const line = doc.lineAt(Math.min(fromB, doc.length)).number
    if (fromB === toB) return { line, to: line, kind: 'removed' }
    return { line, to: doc.lineAt(Math.min(endB, doc.length)).number, kind: fromA === toA ? 'added' : 'changed' }
  })
}

class Mark extends GutterMarker {
  constructor(readonly kind: string) { super() }
  eq(other: Mark) { return other.kind === this.kind }
  toDOM() {
    const dom = document.createElement('div')
    dom.className = 'cm-change'
    dom.dataset.kind = this.kind
    dom.title = 'Show what changed'
    return dom
  }
}
const marks = { added: new Mark('added'), changed: new Mark('changed'), removed: new Mark('removed') }

const reviewing = new Compartment()

export function isReviewing(state: EditorState) {
  const now = reviewing.get(state)
  return Array.isArray(now) && now.length > 0
}

function compared(view: EditorView) {
  const dom = document.createElement('div')
  dom.className = 'goto compared'
  const button = (text: string, label: string, run: () => void) => {
    const node = Object.assign(document.createElement('button'), { type: 'button', className: 'find-option', textContent: text, title: label })
    node.setAttribute('aria-label', label)
    node.addEventListener('click', run)
    return node
  }
  dom.append('Compared with the last commit', button('↑', 'Previous change', () => goToPreviousChunk(view)),
    button('↓', 'Next change', () => goToNextChunk(view)), button('Done', 'Stop comparing', () => review(view, false)))
  return { dom }
}

/** Shows the earlier lines above the new ones, each with a button that puts them back. */
export function review(view: EditorView, on = !isReviewing(view.state)) {
  const { original } = view.state.field(changes)
  if (on && !original) return false
  view.dispatch({ effects: reviewing.reconfigure(on ? [unifiedMergeView({
    original: original!, gutter: false, syntaxHighlightDeletions: true,
    mergeControls(type, action) {
      if (type === 'accept') return document.createElement('span')
      const button = Object.assign(document.createElement('button'), { type: 'button', className: 'put-back', textContent: 'Put back', title: 'Bring back what was here' })
      button.addEventListener('mousedown', action)
      return button
    },
  }), showPanel.of(compared)] : []) })
  return true
}

export const changeMarks = [
  changes, reviewing.of([]),
  gutter({
    class: 'cm-changes',
    markers(view) {
      const { doc } = view.state
      const found: Range<GutterMarker>[] = []
      for (const { line, to, kind } of changedLines(view.state)) {
        for (let at = line; at <= to; at++) found.push(marks[kind].range(doc.line(at).from))
      }
      return RangeSet.of(found, true)
    },
    domEventHandlers: { mousedown(view, line) {
      const number = view.state.doc.lineAt(line.from).number
      if (!changedLines(view.state).some(change => number >= change.line && number <= change.to)) return false
      return review(view)
    } },
  }),
]

export type Author = { from: number; to: number; name: string; time: number; summary: string }
export const setAuthors = StateEffect.define<readonly Author[]>()

const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [['year', 31_536_000], ['month', 2_592_000], ['week', 604_800], ['day', 86_400], ['hour', 3600], ['minute', 60]]

export function ago(time: number, now = Date.now() / 1000) {
  const format = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  for (const [unit, seconds] of units) if (now - time >= seconds) return format.format(-Math.floor((now - time) / seconds), unit)
  return 'just now'
}

class Note extends WidgetType {
  constructor(readonly text: string) { super() }
  eq(other: Note) { return other.text === this.text }
  toDOM() { return Object.assign(document.createElement('span'), { className: 'cm-author', textContent: this.text }) }
}

/** Who last changed the line with the caret, at the end of that line. */
export const authors = StateField.define<{ list: readonly Author[]; shown: DecorationSet }>({
  create: () => ({ list: [], shown: Decoration.none }),
  update(value, tr) {
    let { list } = value
    if (tr.docChanged) list = []
    for (const effect of tr.effects) if (effect.is(setAuthors)) list = effect.value
    if (!list.length) return { list, shown: Decoration.none }
    const line = tr.newDoc.lineAt(tr.newSelection.main.head)
    const author = list.find(({ from, to }) => line.number >= from && line.number <= to)
    if (!author) return { list, shown: Decoration.none }
    const text = author.time ? author.name + ', ' + ago(author.time) + ' · ' + author.summary : 'Not committed yet'
    return { list, shown: Decoration.set(Decoration.widget({ widget: new Note(text), side: 1 }).range(line.to)) }
  },
  provide: field => EditorView.decorations.from(field, value => value.shown),
})
