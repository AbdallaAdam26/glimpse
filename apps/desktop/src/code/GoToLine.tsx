import { closeSearchPanel } from '@codemirror/search'
import { EditorSelection, StateEffect, StateField } from '@codemirror/state'
import { EditorView, showPanel, type Panel } from '@codemirror/view'
import { useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'

const toggle = StateEffect.define<boolean>()

function close(view: EditorView) {
  view.dispatch({ effects: toggle.of(false) })
  view.focus()
}

function GoTo({ view }: { view: EditorView }) {
  const [value, setValue] = useState('')
  const last = view.state.doc.lines

  // Closing takes the focus away too, and the editor can't change again until that is done.
  const leave = () => { setTimeout(() => { if (view.dom.isConnected && view.state.field(goToLine, false)) view.dispatch({ effects: toggle.of(false) }) }) }

  function keydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault()
      return close(view)
    }
    if (event.key !== 'Enter') return
    event.preventDefault()
    if (value) {
      const { from } = view.state.doc.line(Math.min(last, Math.max(1, Number(value))))
      view.dispatch({ selection: EditorSelection.cursor(from), effects: EditorView.scrollIntoView(from, { y: 'center' }) })
    }
    close(view)
  }
  return <div className="goto" role="search" aria-label="Go to line" onKeyDown={keydown}>
    <span>Line</span>
    <div className="find-field">
      <input name="line" aria-label={'Line number, 1 to ' + last} inputMode="numeric" autoComplete="off" placeholder={String(view.state.doc.lineAt(view.state.selection.main.head).number)}
        value={value} onChange={event => setValue(event.target.value.replace(/\D/g, '').slice(0, 7))} onBlur={leave} />
    </div>
    <span>of {last}</span>
  </div>
}

function createPanel(view: EditorView): Panel {
  const dom = document.createElement('div')
  const root = createRoot(dom)
  flushSync(() => root.render(<GoTo view={view} />))
  return { dom, top: true, mount() { dom.querySelector('input')?.focus() }, destroy() { setTimeout(() => root.unmount()) } }
}

export const goToLine = StateField.define<boolean>({
  create: () => false,
  update(open, tr) {
    for (const effect of tr.effects) if (effect.is(toggle)) open = effect.value
    return open
  },
  provide: field => showPanel.from(field, open => open ? createPanel : null),
})

export function openGoToLine(view: EditorView) {
  closeSearchPanel(view)
  view.dispatch({ effects: toggle.of(true) })
  return true
}
