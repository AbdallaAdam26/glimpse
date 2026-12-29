import type { EditorView } from '@codemirror/view'

export function summaryButton(view: EditorView) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'glimpse-inline-summary'
  button.onmousedown = event => event.preventDefault()
  button.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || event.altKey || event.ctrlKey ||
        event.metaKey || event.shiftKey || !view.contentDOM.contains(button)) return
    event.preventDefault()
    event.stopPropagation()
    view.focus()
  })
  return button
}

export type SummaryHint = { text: string, line: number }

export function summaryTitle(summary: string, hint?: SummaryHint) {
  return hint ? summary + ' Trade-off on line ' + hint.line + ': ' + hint.text : summary
}

export function labelSummary(button: HTMLButtonElement, summary: string, hint?: SummaryHint, prefix = '') {
  button.title = summaryTitle(summary, hint)
  if (hint) {
    button.dataset.tradeoff = 'true'
  } else {
    delete button.dataset.tradeoff
  }
  button.setAttribute('aria-label', prefix + button.title + ' Open Context')
}
