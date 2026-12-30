import { searchIcons } from './searchIcons'
import { attachSearchFeedback, updateSearchFeedback } from './searchFeedback'
import { getSearchQuery, openSearchPanel, searchPanelOpen } from '@codemirror/search'
import { EditorView, keymap } from '@codemirror/view'

let sequence = 0

function addDisclosure(view: EditorView) {
  const field = view.dom.querySelector<HTMLInputElement>('.cm-search input[name=replace]')
  const panel = field?.closest('.cm-search')
  const lineBreak = panel?.querySelector('br')
  const replace = panel?.querySelector('button[name=replace]')
  const all = panel?.querySelector('button[name=replaceAll]')
  if (!field || !panel || !lineBreak || !replace || !all) return

  const group = document.createElement('span')
  group.id = 'replace-fields-' + ++sequence
  group.className = 'replace-fields'
  const toggle = document.createElement('button')
  toggle.type = 'button'
  toggle.className = 'replace-toggle'
  toggle.textContent = view.state.phrase('Replace')
  const mac = /Mac/.test(navigator.platform)
  toggle.title = toggle.textContent + (mac ? ' · ⌥⌘F' : ' · Ctrl+H')
  toggle.setAttribute('aria-keyshortcuts', mac ? 'Alt+Meta+F' : 'Control+H')
  toggle.setAttribute('aria-controls', group.id)
  toggle.setAttribute('aria-expanded', 'false')
  lineBreak.before(toggle, group)
  group.append(lineBreak, field, replace, all)

  group.addEventListener('focusin', event => {
    toggle.setAttribute('aria-expanded', 'true')
    if (event.target instanceof HTMLElement) event.target.scrollIntoView({ block: 'nearest' })
  })
  toggle.onclick = () => {
    const open = toggle.getAttribute('aria-expanded') === 'true'
    toggle.setAttribute('aria-expanded', String(!open))
    if (open) toggle.focus()
    else field.focus()
  }
}

function openReplace(view: EditorView) {
  if (view.state.readOnly) return false
  if (!searchPanelOpen(view.state)) openSearchPanel(view)
  const toggle = view.dom.querySelector<HTMLButtonElement>('.replace-toggle')
  toggle?.setAttribute('aria-expanded', 'true')
  view.dom.querySelector<HTMLInputElement>('.cm-search input[name=replace]')?.select()
  return true
}

export const compactFind = [
  EditorView.updateListener.of(({ view, startState, state }) => {
    if (!searchPanelOpen(state)) return
    if (!searchPanelOpen(startState)) {
      const panel = view.dom.querySelector('.cm-search')
      if (!panel) return
      searchIcons(panel)
      addDisclosure(view)
      attachSearchFeedback(view, panel)
    } else if (state.doc === startState.doc && state.selection.eq(startState.selection) &&
      getSearchQuery(state) === getSearchQuery(startState)) return
    updateSearchFeedback(view)
  }),
  keymap.of([{ key: 'Ctrl-h', mac: 'Alt-Mod-f', scope: 'editor search-panel', run: openReplace }]),
]
