import { closeSearchPanel, getSearchQuery, openSearchPanel, searchPanelOpen, setSearchQuery } from '@codemirror/search'
import { Compartment, EditorState, Transaction } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { drawnSelection } from './cursorStyle'

const access = new Compartment()
const locked = [
  EditorState.readOnly.of(true),
  EditorState.transactionFilter.of(tr => tr.docChanged ? [] : tr),
  EditorView.editable.of(false),
  EditorView.contentAttributes.of({ tabindex: '0' }),
  EditorView.domEventHandlers({ beforeinput: () => true }),
  drawnSelection,
]

export function sourceAccess(readOnly: boolean) {
  return access.of(readOnly ? locked : [])
}

export function updateAccess(view: EditorView, readOnly: boolean) {
  if (view.state.readOnly === readOnly) return
  const active = view.root.activeElement
  const searching = active?.closest('.cm-search') && view.dom.contains(active)
  const query = searchPanelOpen(view.state) ? getSearchQuery(view.state) : null
  if (query) closeSearchPanel(view)
  view.dispatch({
    effects: access.reconfigure(readOnly ? locked : []),
    annotations: Transaction.addToHistory.of(false),
  })
  if (query) {
    openSearchPanel(view)
    view.dispatch({ effects: setSearchQuery.of(query) })
  }
  if (active === view.contentDOM) view.focus()
  else if (query && !searching && active instanceof HTMLElement) active.focus({ preventScroll: true })
}
