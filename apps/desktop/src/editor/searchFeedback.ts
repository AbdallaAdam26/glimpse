import { getSearchQuery } from '@codemirror/search'
import type { EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'

export function attachSearchFeedback(view: EditorView, panel: Element) {
  const field = panel.querySelector<HTMLInputElement>('[name=search]')
  if (!field) return
  const feedback = document.createElement('span')
  feedback.className = 'find-feedback'
  feedback.setAttribute('role', 'status')
  field.after(feedback)

  field.addEventListener('input', event => {
    if (event instanceof InputEvent && event.isComposing) return
    field.dispatchEvent(new Event('change'))
  })

  let before: EditorState | undefined
  function start(event: Event) {
    const navigating = event instanceof KeyboardEvent
      ? event.key === 'Enter' && event.target === field && !event.isComposing
      : event.target instanceof Element && event.target.closest('[name=next], [name=prev]')
    before = navigating ? view.state : undefined
  }
  function finish() {
    if (before === view.state && getSearchQuery(view.state).valid) feedback.textContent = 'No matches'
    before = undefined
  }
  for (const type of ['keydown', 'click']) {
    panel.addEventListener(type, start, true)
    panel.addEventListener(type, finish)
  }
}

function matchCount(state: EditorState) {
  const query = getSearchQuery(state)
  if (!query.valid || query.regexp || state.doc.length > 100_000) return ''
  const selection = state.selection.main
  const cursor = query.getCursor(state)
  let count = 0
  let current = 0
  for (let result = cursor.next(); !result.done; result = cursor.next()) {
    if (++count > 1000) return '1000+ matches'
    if (result.value.from === selection.from && result.value.to === selection.to) current = count
  }
  if (!count) return 'No matches'
  if (current) return current + ' / ' + count
  return count === 1 ? '1 match' : count + ' matches'
}

export function updateSearchFeedback(view: EditorView) {
  const field = view.dom.querySelector('.cm-search [name=search]')
  const feedback = view.dom.querySelector('.find-feedback')
  if (!field || !feedback) return
  const query = getSearchQuery(view.state)
  const invalid = query.search && !query.valid
  if (invalid) field.setAttribute('aria-invalid', 'true')
  else field.removeAttribute('aria-invalid')
  const message = invalid ? 'Invalid regular expression' : matchCount(view.state)
  if (feedback.textContent !== message) feedback.textContent = message
}
