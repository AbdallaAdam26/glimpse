import { invertedEffects } from '@codemirror/commands'
import { EditorState, StateEffect, StateField } from '@codemirror/state'

const restore = StateEffect.define<readonly string[]>()

export function lineEndings(source: string) {
  const breaks = source.match(/\r\n?|\n/g) ?? []
  const preferred = breaks[0] ?? '\n'
  if (breaks.every(value => value === preferred)) {
    return {
      extensions: [],
      serialize: (state: EditorState) => state.doc.sliceString(0, undefined, preferred),
    }
  }

  const endings = StateField.define<readonly string[]>({
    create: () => breaks,
    update(previous, tr) {
      for (let i = tr.effects.length - 1; i >= 0; i--) {
        const effect = tr.effects[i]
        if (effect.is(restore)) return effect.value
      }
      if (!tr.docChanged) return previous
      const next: string[] = []
      let cursor = 0
      tr.changes.iterChanges((from, to, _a, _b, inserted) => {
        const first = tr.startState.doc.lineAt(from).number - 1
        const last = tr.startState.doc.lineAt(to).number - 1
        if (first === last && inserted.lines === 1) return
        while (cursor < first) next.push(previous[cursor++])
        for (let i = 1; i < inserted.lines; i++) next.push(preferred)
        cursor = last
      })
      return cursor || next.length ? next.concat(previous.slice(cursor)) : previous
    },
  })
  return {
    extensions: [
      endings,
      invertedEffects.of(tr => tr.docChanged ? [restore.of(tr.startState.field(endings))] : []),
    ],
    serialize(state: EditorState) {
      const separators = state.field(endings)
      let index = 0
      return state.doc.toString().replace(/\n/g, () => separators[index++])
    },
  }
}
