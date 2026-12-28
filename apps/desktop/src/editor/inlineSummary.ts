import { foldState, foldedRanges } from '@codemirror/language'
import { StateEffect, StateField, Transaction } from '@codemirror/state'
import { Decoration, EditorView, WidgetType } from '@codemirror/view'
import type { BlockContext } from './blockContext'

export type InlineSummary = { block: BlockContext, open: () => void, hint?: { text: string, line: number } }

class SummaryWidget extends WidgetType {
  constructor(readonly block: BlockContext, readonly hint: InlineSummary['hint'], readonly open: () => void) {
    super()
  }

  get estimatedHeight() { return 24 }

  toDOM() {
    const button = document.createElement('button')
    const text = this.block.summary!.text
    button.type = 'button'
    button.className = 'glimpse-inline-summary'
    button.textContent = button.title = text
    if (this.hint) {
      button.dataset.tradeoff = 'true'
      button.title += ' Trade-off on line ' + this.hint.line + ': ' + this.hint.text
    }
    button.setAttribute('aria-label', button.title + ' Open Context')
    button.setAttribute('aria-keyshortcuts', 'F8')
    button.setAttribute('aria-controls', 'context')
    button.onmousedown = event => event.preventDefault()
    button.onclick = this.open
    return button
  }
}

const show = StateEffect.define<SummaryWidget | null>()

export const summaryField = StateField.define<SummaryWidget | null>({
  create: () => null,
  update(widget, tr) {
    if (tr.docChanged) return null
    for (const effect of tr.effects) if (effect.is(show)) return effect.value
    return widget
  },
  provide: field => EditorView.decorations.compute([field, foldState], state => {
    const widget = state.field(field)
    if (!widget) return Decoration.none
    const range = widget.block.sourceRanges?.find(item => item.kind === 'block')
    const from = state.doc.line(range?.line ?? widget.block.line).from
    let hidden = false
    foldedRanges(state).between(from, range?.from ?? from, (start, end) => {
      if (start <= (range?.from ?? from) && end > from) hidden = true
    })
    return hidden ? Decoration.none : Decoration.set([Decoration.widget({ widget, block: true, side: -1 }).range(from)])
  }),
})

export function inlineSummaries(editor: { current: EditorView | null }) {
  let active: BlockContext | null = null
  let request: InlineSummary | undefined

  function sync() {
    const view = editor.current
    if (!view) return
    const block = request?.block === active && active?.summary?.text ? active : null
    const current = view.state.field(summaryField)
    const hint = block ? request?.hint : undefined
    if ((current?.block ?? null) === block && current?.hint?.line === hint?.line &&
        current?.hint?.text === hint?.text) return
    const widget = block && new SummaryWidget(block, hint, () => {
      if (request?.block === block && active === block) request.open()
    })
    view.dispatch({ effects: show.of(widget), annotations: Transaction.addToHistory.of(false) })
  }

  return {
    track(block: BlockContext | null) {
      active = block
      if (request) queueMicrotask(sync)
    },
    update(value?: InlineSummary) {
      request = value
      sync()
    },
  }
}
