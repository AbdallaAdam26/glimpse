import { getSearchQuery } from '@codemirror/search'
import type { EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'

export function attachSearchFeedback(view: EditorView, panel: Element) {
  const field = panel.querySelector<HTMLInputElement>('[name=search]')
  if (!field) return
  const feedback = document.createElement('span')
  feedback.className = 'find-feedback'
  feedback.setAttribute('role', 'status')
  panel.append(feedback)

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

export function updateSearchFeedback(view: EditorView) {
  const field = view.dom.querySelector('.cm-search [name=search]')
  const feedback = view.dom.querySelector('.find-feedback')
  if (!field || !feedback) return
  const query = getSearchQuery(view.state)
  const invalid = query.search && !query.valid
  if (invalid) field.setAttribute('aria-invalid', 'true')
  else field.removeAttribute('aria-invalid')
  feedback.textContent = invalid ? 'Invalid regular expression' : ''
}
