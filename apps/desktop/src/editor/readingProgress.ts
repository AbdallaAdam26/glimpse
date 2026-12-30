import { foldAll, foldEffect, foldedRanges, foldKeymap, unfoldAll, unfoldEffect } from '@codemirror/language'
import { StateEffect, StateField, type EditorState } from '@codemirror/state'
import { Decoration, type DecorationSet, type EditorView } from '@codemirror/view'

type Progress = { parsed: number, manual: DecorationSet }
export const readingBoundary = StateEffect.define<number | null>()
const marker = Decoration.mark({})

export const readingProgress = StateField.define<Progress | null>({
  create: () => null,
  update(progress, tr) {
    if (tr.docChanged) return null
    for (const effect of tr.effects) {
      if (effect.is(readingBoundary)) {
        return effect.value === null ? null : { parsed: effect.value, manual: Decoration.none }
      }
    }
    if (!progress) return null
    const add = tr.effects.flatMap(effect =>
      effect.is(unfoldEffect) || effect.is(foldEffect) ? [marker.range(effect.value.from, effect.value.to)] : [])
    return add.length ? { ...progress, manual: progress.manual.update({ add, sort: true }) } : progress
  },
})

export function protectVisible(state: EditorState, progress: Progress) {
  const current = foldedRanges(state)
  return (from: number, to: number) => {
    if (state.selection.ranges.some(range => range.from <= to && range.to >= from)) return true
    let overlap = false
    const check = (a: number, b: number) => {
      if (a < to && b > from) {
        overlap = true
        return false
      }
    }
    current.between(from, to, check)
    progress.manual.between(from, to, check)
    return overlap
  }
}

export function cancelReading(view: EditorView) {
  if (view.state.field(readingProgress, false)) view.dispatch({ effects: readingBoundary.of(null) })
}

export const foldedAll = StateEffect.define<null>()

function overrideReading(command: typeof foldAll) {
  return (view: EditorView) => {
    cancelReading(view)
    const { scrollTop, clientHeight } = view.scrollDOM
    const top = scrollTop - view.documentPadding.top
    const caret = view.lineBlockAt(view.state.selection.main.head)
    const anchor = caret.top >= top && caret.bottom <= top + clientHeight
      ? caret : view.lineBlockAtHeight(Math.max(0, top))
    if (!command(view)) return false
    if (command === foldAll && foldedRanges(view.state).size) view.dispatch({ effects: foldedAll.of(null) })
    view.coordsAtPos(anchor.from)
    view.scrollDOM.scrollTop = scrollTop + view.lineBlockAt(anchor.from).top - anchor.top
    return true
  }
}

export const foldEverything = overrideReading(foldAll)
export const unfoldEverything = overrideReading(unfoldAll)
export const readingKeymap = foldKeymap.map(binding =>
  binding.run === foldAll || binding.run === unfoldAll ? { ...binding, run: overrideReading(binding.run) } : binding)
