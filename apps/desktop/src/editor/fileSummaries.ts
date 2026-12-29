import { foldedRanges, foldState } from '@codemirror/language'
import { StateEffect, StateField, Transaction, type EditorState } from '@codemirror/state'
import { Decoration, EditorView, WidgetType } from '@codemirror/view'
import { unfoldIntersecting } from './folds'
import { revealPosition } from './navigation'
import { summaryField } from './inlineSummary'
import { labelSummary, summaryButton, type SummaryHint } from './summaryButton'

export type FileSummaries = (line: number, offset: number, hint?: SummaryHint) => void
export type SummaryRow = {
  name: string, line: number, offset: number, summary: string, hint?: SummaryHint
  range?: { from: number, to: number }
}

function buttons(view: EditorView) {
  return Array.from(view.contentDOM.querySelectorAll<HTMLButtonElement>('.glimpse-file-summary'))
}

class FileSummary extends WidgetType {
  constructor(readonly item: SummaryRow, readonly activate: FileSummaries, readonly hints: boolean) {
    super()
  }

  get estimatedHeight() { return 24 }

  toDOM(view: EditorView) {
    const button = summaryButton(view)
    button.classList.add('glimpse-file-summary')
    button.tabIndex = -1
    button.dataset.line = String(this.item.line)
    button.textContent = this.item.summary
    this.bind(button, view)
    return button
  }

  updateDOM(button: HTMLButtonElement, view: EditorView, previous: this) {
    if (this.item !== previous.item) return false
    this.bind(button, view)
    return true
  }

  private bind(button: HTMLButtonElement, view: EditorView) {
    const { name, line, offset, summary, range } = this.item
    const hint = this.hints ? this.item.hint : undefined
    labelSummary(button, summary, hint, name + ', line ' + line + '. ')
    button.setAttribute('aria-keyshortcuts', range ? 'ArrowUp ArrowDown Shift+Enter' : 'ArrowUp ArrowDown')
    if (range) button.title += ' Shift+Enter or Shift+click to reveal source.'
    const current = () => button.isConnected && !view.compositionStarted && view.state.field(rows).includes(this)
    const reveal = () => {
      if (!range || !current() || !visible(view.state, this)) return
      revealPosition(view, offset, unfoldIntersecting(view.state, [range]), view.state.doc.line(line).from)
      view.focus()
    }
    button.onclick = event => {
      if (event.shiftKey) return reveal()
      if (!current()) return
      if (hint) this.activate(line, offset, hint)
      else this.activate(line, offset)
    }
    button.onkeydown = event => {
      if (event.shiftKey && event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        if (!event.isComposing && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) reveal()
        return
      }
      if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
      event.preventDefault()
      moveFocus(view, this, event.key === 'ArrowDown' ? 1 : -1)
    }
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

const measureGutter = {
  key: rows,
  read(view: EditorView) {
    return view.scrollDOM.querySelector('.cm-gutters-before')?.getBoundingClientRect().width ?? 0
  },
  write(width: number, view: EditorView) {
    view.scrollDOM.style.setProperty('--summary-gutter', width + 'px')
  },
}

export const fileSummaryExtension = [
  rows,
  EditorView.updateListener.of(({ view, startState, state, viewportChanged, geometryChanged, transactions }) => {
    if (!state.field(rows).length && !state.field(summaryField)) return
    const first = !startState.field(rows).length && !startState.field(summaryField)
    if (first || geometryChanged || transactions.some(tr => tr.reconfigured)) view.requestMeasure(measureGutter)
    if (!state.field(rows).length) return
    if (!viewportChanged && state.field(rows) === startState.field(rows) &&
        state.field(foldState) === startState.field(foldState)) return
    const list = buttons(view)
    if (list.length && !list.some(button => button.tabIndex === 0)) list[0].tabIndex = 0
  }),
]

export function displaySummaries(view: EditorView, items: SummaryRow[], activate: FileSummaries, hints: boolean) {
  if (!items.length && !view.state.field(rows).length) return
  view.dispatch({
    effects: show.of(items.map(item => new FileSummary(item, activate, hints))),
    annotations: Transaction.addToHistory.of(false),
  })
}
