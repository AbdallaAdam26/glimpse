import { searchPanelOpen } from '@codemirror/search'
import { StateEffect, StateField, type EditorState } from '@codemirror/state'
import { EditorView, keymap, showTooltip, type Tooltip } from '@codemirror/view'
import { serialize } from './endings'
import { referenceAtCaret } from './referenceHighlights'
import { sliceSource } from './sourceRanges'

const setPeek = StateEffect.define<Tooltip | null>()
const peek = StateField.define<Tooltip | null>({
  create: () => null,
  update(value, tr) {
    if (tr.docChanged || tr.selection || tr.reconfigured) return null
    for (const effect of tr.effects) if (effect.is(setPeek)) return effect.value
    return value && searchPanelOpen(tr.state) ? null : value
  },
  provide: field => showTooltip.from(field),
})

function excerpt(state: EditorState, from: number, end: number) {
  const { doc } = state
  const line = doc.lineAt(from).number
  let to = Math.min(end, from + 480, doc.line(Math.min(line + 6, doc.lines)).to)
  if (to < end && /[\uD800-\uDBFF]/.test(doc.sliceString(to - 1, to))) to--
  const title = `Definition · Line ${line}${to < end ? ' · Truncated' : ''}`
  return { title, source: sliceSource(serialize(state), { from, to }) }
}

function open(view: EditorView) {
  const reference = referenceAtCaret(view)
  if (!reference || reference.index === 0) return false
  const { title, source } = excerpt(view.state, reference.from, reference.to)
  if (!source) return false
  const tooltip: Tooltip = {
    pos: view.state.selection.main.head,
    create() {
      const doc = view.dom.ownerDocument
      const dom = doc.createElement('div')
      dom.className = 'glimpse-definition-peek'
      dom.setAttribute('role', 'tooltip')
      const heading = doc.createElement('div')
      heading.textContent = title
      const code = doc.createElement('pre')
      code.textContent = source
      dom.append(heading, code)
      return { dom, offset: { x: 0, y: 4 } }
    },
  }
  view.dispatch({ effects: [setPeek.of(tooltip), EditorView.announce.of(title + '\n' + source)] })
  return true
}

function dismiss(view: EditorView) {
  if (!view.state.field(peek)) return false
  view.dispatch({ effects: setPeek.of(null) })
  return true
}

export const definitionPeek = [
  peek,
  keymap.of([{ key: 'Alt-F12', run: open }, { key: 'Escape', run: dismiss }]),
  EditorView.domEventObservers({
    scroll(_, view) { dismiss(view) },
    blur(_, view) { dismiss(view) },
  }),
]
