export type SummaryHint = { text: string, line: number }

export function labelSummary(button: HTMLButtonElement, summary: string, hint?: SummaryHint, prefix = '') {
  button.title = summary
  if (hint) {
    button.dataset.tradeoff = 'true'
    button.title += ' Trade-off on line ' + hint.line + ': ' + hint.text
  } else {
    delete button.dataset.tradeoff
  }
  button.setAttribute('aria-label', prefix + button.title + ' Open Context')
}
