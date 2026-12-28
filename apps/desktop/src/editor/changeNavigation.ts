import type { Chunk } from '@codemirror/merge'
import { StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view'

const markChange = StateEffect.define<number>()
const active = Decoration.line({ class: 'cm-change-target' })

export const changeNavigation = [
  StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(value, transaction) {
      for (const effect of transaction.effects) {
        if (effect.is(markChange)) return Decoration.set([active.range(effect.value)])
      }
      return value
    },
    provide: field => EditorView.decorations.from(field),
  }),
  EditorView.scrollHandler.of((view, range, options) => {
    if (options.y !== 'start') return false
    view.scrollDOM.scrollTop = view.lineBlockAt(range.head).top - options.yMargin
    return true
  }),
]

export function revealChange(view: EditorView, chunk: Chunk) {
  const { contentDOM } = view
  const selection = contentDOM.ownerDocument.getSelection()
  if (!view.hasFocus && selection && contentDOM.contains(selection.anchorNode) && contentDOM.contains(selection.focusNode)) {
    selection.removeAllRanges()
  }
  const anchor = chunk.fromB
  view.dispatch({
    selection: { anchor },
    effects: [
      markChange.of(anchor),
      EditorView.scrollIntoView(anchor, { y: 'start', yMargin: 6 }),
    ],
    userEvent: 'select.byChunk',
  })
}
