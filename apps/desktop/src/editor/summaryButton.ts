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
