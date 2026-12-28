import { invertedEffects } from '@codemirror/commands'
import { EditorState, StateEffect, StateField } from '@codemirror/state'

type Endings = { preferred: string; mixed?: readonly string[] }

function detect(source: string): Endings {
  const breaks = source.match(/\r\n?|\n/g) ?? []
  const preferred = breaks[0] ?? '\n'
  return breaks.every(value => value === preferred) ? { preferred } : { preferred, mixed: breaks }
}

const replace = StateEffect.define<Endings>()

const endings = StateField.define<Endings>({
  create: () => ({ preferred: '\n' }),
  update(previous, tr) {
    if (tr.startState.readOnly) return previous
    for (let i = tr.effects.length - 1; i >= 0; i--) {
      const effect = tr.effects[i]
      if (effect.is(replace)) return effect.value
    }
    const { preferred, mixed } = previous
    if (!tr.docChanged || !mixed) return previous
    const next: string[] = []
    let cursor = 0
    tr.changes.iterChanges((from, to, _a, _b, inserted) => {
      const first = tr.startState.doc.lineAt(from).number - 1
      const last = tr.startState.doc.lineAt(to).number - 1
      if (first === last && inserted.lines === 1) return
      while (cursor < first) next.push(mixed[cursor++])
      for (let i = 1; i < inserted.lines; i++) next.push(preferred)
      cursor = last
    })
    return cursor || next.length ? { preferred, mixed: next.concat(mixed.slice(cursor)) } : previous
  },
})

export function lineEndings(source: string) {
  return [
    endings.init(() => detect(source)),
    invertedEffects.of(tr => tr.docChanged ? [replace.of(tr.startState.field(endings))] : []),
  ]
}

export function revisionEndings(source: string) {
  return replace.of(detect(source))
}

export function serialize(state: EditorState, from = 0, to = state.doc.length) {
  const { preferred, mixed } = state.field(endings)
  if (!mixed) return state.doc.sliceString(from, to, preferred)
  const source = state.doc.sliceString(from, to)
  let index = state.doc.lineAt(from).number - 1
  return source.replace(/\n/g, (_, offset) => {
    const previous = mixed[index - 1]
    const ending = mixed[index++]
    if (previous !== '\r' || ending !== '\n') return ending
    const adjacent = offset ? source[offset - 1] === '\n' : state.doc.lineAt(from).from === from
    return adjacent ? '\r\n' : ending
  })
}
