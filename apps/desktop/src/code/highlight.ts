import { RangeSet, StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView, GutterMarker, gutterLineClass, type DecorationSet } from '@codemirror/view'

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

export type Thing = { from: number; to: number; tone: number }
export const showThings = StateEffect.define<Thing[]>()

const names = [1, 2, 3, 4, 5].map(tone => Decoration.mark({ class: 'cm-thing', attributes: { 'data-tone': String(tone) } }))

/** Underlines the things in the panel's picture in the colors they have there. */
export const things = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    value = value.map(tr.changes)
    for (const effect of tr.effects) {
      if (!effect.is(showThings)) continue
      value = Decoration.set(effect.value.filter(({ to }) => to <= tr.state.doc.length)
        .map(({ from, to, tone }) => names[tone - 1].range(from, to)), true)
    }
    return value
  },
  provide: field => EditorView.decorations.from(field),
})

export const showExplained = StateEffect.define<Lines | null>()

class Explained extends GutterMarker { elementClass = 'cm-explained' }
const bar = new Explained()

/** A quiet line beside the code the panel is explaining. */
export const explained = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  update(value, tr) {
    value = value.map(tr.changes)
    for (const effect of tr.effects) {
      if (!effect.is(showExplained)) continue
      const { doc } = tr.state
      const markers = []
      if (effect.value) {
        const to = Math.min(doc.lines, effect.value.to)
        for (let line = Math.max(1, effect.value.from); line <= to; line++) markers.push(bar.range(doc.line(line).from))
      }
      value = RangeSet.of(markers)
    }
    return value
  },
  provide: field => gutterLineClass.from(field),
})
