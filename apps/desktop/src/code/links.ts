import { ensureSyntaxTree } from '@codemirror/language'
import { Prec, StateEffect, StateField, type EditorState } from '@codemirror/state'
import { Decoration, EditorView, hoverTooltip, keymap, type DecorationSet } from '@codemirror/view'
import { createElement as h, Fragment } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { definitionAt, type Found } from '../editor/definition'
import { Prose } from '../explain/Prose'
import { mac } from '../shortcuts'

/** A short word on what a name is: a sentence for a function, or the line that makes it. */
export type Hint = { text?: string; code?: string; where: string }

const showLink = StateEffect.define<Found | null>()
const underline = Decoration.mark({ class: 'cm-link' })

const link = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    if (tr.docChanged) value = Decoration.none
    for (const effect of tr.effects) {
      if (effect.is(showLink)) value = effect.value ? Decoration.set(underline.range(effect.value.from, effect.value.to)) : Decoration.none
    }
    return value
  },
  provide: field => EditorView.decorations.from(field),
})

const held = (event: MouseEvent | KeyboardEvent) => (mac ? event.metaKey : event.ctrlKey) && !event.altKey && !event.shiftKey

export function links(path: string, follow: (found: Found) => void, peek: (found: Found) => Promise<Hint | null>) {
  function at(state: EditorState, pos: number) {
    const tree = ensureSyntaxTree(state, state.doc.length, 30)
    return tree && definitionAt(state.doc, tree, pos, path)
  }
  /** The name under the pointer itself. The closest one on the line is not enough. */
  function under(view: EditorView, { clientX: x, clientY: y }: { clientX: number; clientY: number }) {
    const pos = view.posAtCoords({ x, y })
    const found = pos === null ? null : at(view.state, pos)
    if (!found) return null
    const from = view.coordsAtPos(found.from, 1)
    const to = view.coordsAtPos(found.to, -1)
    // A name that wraps onto a second row has no single box to compare with.
    if (from && to && from.top === to.top && (x < from.left - 1 || x > to.right + 1)) return null
    return found
  }
  function show(view: EditorView, found: Found | null) {
    const shown = view.state.field(link).iter()
    if ((shown.value ? shown.from : -1) !== (found?.from ?? -1)) view.dispatch({ effects: showLink.of(found) })
  }

  let pointer: { clientX: number; clientY: number } | undefined
  return [
    link,
    Prec.highest(EditorView.domEventHandlers({
      mousemove(event, view) {
        pointer = { clientX: event.clientX, clientY: event.clientY }
        show(view, held(event) ? under(view, event) : null)
      },
      mouseleave(_, view) { pointer = undefined; show(view, null) },
      keydown(event, view) { if (pointer && held(event) && /^(?:Meta|Control)$/.test(event.key)) show(view, under(view, pointer)) },
      keyup(event, view) { if (!held(event)) show(view, null) },
      blur(_, view) { show(view, null) },
      mousedown(event, view) {
        if (event.button || !held(event)) return false
        const found = under(view, event)
        if (!found) return false
        event.preventDefault()
        show(view, null)
        follow(found)
        return true
      },
    })),
    keymap.of([{ key: 'F12', run(view) {
      const found = at(view.state, view.state.selection.main.head)
      if (found) follow(found)
      return true
    } }]),
    hoverTooltip(async (view, pos) => {
      const found = at(view.state, pos)
      const hint = found && await peek(found)
      if (!found || !hint) return null
      return {
        pos: found.from, end: found.to, above: true,
        create() {
          const dom = document.createElement('div')
          dom.className = 'hint'
          const root = createRoot(dom)
          flushSync(() => root.render(h(Fragment, null,
            hint.text ? h('p', null, h(Prose, { text: hint.text })) : h('code', { className: 'hint-code' }, hint.code),
            h('small', null, hint.where + ' · ' + (mac ? '⌘' : 'Ctrl') + '-click to go there'))))
          return { dom, destroy() { setTimeout(() => root.unmount()) } }
        },
      }
    }, { hoverTime: 350, hideOnChange: true }),
  ]
}
