import { StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view'

export type Lines = { from: number; to: number }

export const showLines = StateEffect.define<Lines | null>()

const mark = Decoration.line({ class: 'cm-evidence' })

export const evidence = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    value = value.map(tr.changes)
    for (const effect of tr.effects) {
      if (!effect.is(showLines)) continue
      if (!effect.value) return Decoration.none
      const { doc } = tr.state
      const from = Math.max(1, effect.value.from)
      const to = Math.min(doc.lines, effect.value.to)
      const lines = []
      for (let line = from; line <= to; line++) lines.push(mark.range(doc.line(line).from))
      return Decoration.set(lines)
    }
    return value
  },
  provide: field => EditorView.decorations.from(field),
})
