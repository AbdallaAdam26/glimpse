import { foldedRanges, foldState } from '@codemirror/language'
import { StateEffect, StateField, Transaction, type EditorState } from '@codemirror/state'
import { Decoration, EditorView, WidgetType } from '@codemirror/view'

export type FileSummaries = (line: number, offset: number) => void
export type SummaryRow = { name: string, line: number, offset: number, summary: string }

function buttons(view: EditorView) {
  return Array.from(view.contentDOM.querySelectorAll<HTMLButtonElement>('.glimpse-file-summary'))
}

class FileSummary extends WidgetType {
  constructor(readonly item: SummaryRow, readonly activate: FileSummaries) {
    super()
  }

  get estimatedHeight() { return 24 }

  toDOM(view: EditorView) {
    const { name, line, offset, summary } = this.item
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'glimpse-inline-summary glimpse-file-summary'
    button.tabIndex = -1
    button.dataset.line = String(line)
    button.textContent = button.title = summary
    button.setAttribute('aria-label', name + ', line ' + line + '. ' + summary + ' Open Context')
    button.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown')
    button.onmousedown = event => event.preventDefault()
    button.onclick = () => {
      if (button.isConnected && view.state.field(rows).includes(this)) this.activate(line, offset)
    }
    button.onkeydown = event => {
      if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
      event.preventDefault()
      moveFocus(view, this, event.key === 'ArrowDown' ? 1 : -1)
    }
    return button
  }
}

const show = StateEffect.define<FileSummary[]>()
const rows = StateField.define<FileSummary[]>({
  create: () => [],
  update(value, tr) {
    if (tr.docChanged && value.length) return []
    for (const effect of tr.effects) if (effect.is(show)) return effect.value
    return value
  },
  provide: field => EditorView.decorations.compute([field, foldState], state => {
    const ranges = state.field(field).filter(widget => visible(state, widget)).map(widget =>
      Decoration.widget({ widget, block: true, side: -1 }).range(state.doc.line(widget.item.line).from))
    return Decoration.set(ranges)
  }),
})

function visible(state: EditorState, widget: FileSummary) {
  const { line, offset } = widget.item
  const from = state.doc.line(line).from
  let hidden = false
  foldedRanges(state).between(from, offset, (start, end) => {
    if (start <= offset && end > from) hidden = true
  })
  return !hidden
}

function moveFocus(view: EditorView, current: FileSummary, direction: number) {
  const list = view.state.field(rows)
  const start = list.indexOf(current)
  if (start < 0) return
  for (let index = start + direction; list[index]; index += direction) {
    const next = list[index]
    if (!visible(view.state, next)) continue
    const selector = '.glimpse-file-summary[data-line="' + next.item.line + '"]'
    const find = () => view.contentDOM.querySelector<HTMLButtonElement>(selector)
    const focus = (button: HTMLButtonElement | null) => {
      if (!button || view.state.field(rows) !== list) return
      for (const row of buttons(view)) row.tabIndex = row === button ? 0 : -1
      button.focus()
    }
    const button = find()
    if (button) return focus(button)
    view.dispatch({ effects: EditorView.scrollIntoView(next.item.offset, { y: 'center' }) })
    view.requestMeasure({ read: find, write: focus })
    return
  }
}

export const fileSummaryExtension = [
  rows,
  EditorView.updateListener.of(({ view, startState, state, viewportChanged }) => {
    if (!state.field(rows).length || !viewportChanged && state.field(rows) === startState.field(rows) &&
        state.field(foldState) === startState.field(foldState)) return
    const list = buttons(view)
    if (list.length && !list.some(button => button.tabIndex === 0)) list[0].tabIndex = 0
  }),
]

export function displaySummaries(view: EditorView, items: SummaryRow[], activate: FileSummaries) {
  if (!items.length && !view.state.field(rows).length) return
  view.dispatch({
    effects: show.of(items.map(item => new FileSummary(item, activate))),
    annotations: Transaction.addToHistory.of(false),
  })
}
