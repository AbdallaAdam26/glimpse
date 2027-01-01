import {
  closeSearchPanel, findNext, findPrevious, getSearchQuery, replaceAll, replaceNext, search, SearchQuery, setSearchQuery,
} from '@codemirror/search'
import type { Text } from '@codemirror/state'
import { runScopeHandlers, type EditorView, type Panel } from '@codemirror/view'
import { useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Button, IconButton } from '../ui/controls'

const most = 999

function matches(view: EditorView, query: SearchQuery) {
  const found: number[] = []
  if (!query.valid) return found
  const cursor = query.getCursor(view.state)
  for (let next = cursor.next(); !next.done && found.length <= most; next = cursor.next()) found.push(next.value.from)
  return found
}

function position(query: SearchQuery, found: number[], at: number) {
  if (!query.search) return ''
  if (!query.valid) return 'Invalid pattern'
  if (!found.length) return 'No results'
  const total = found.length > most ? most + '+' : found.length
  const index = found.indexOf(at)
  return index < 0 ? total + (found.length === 1 ? ' result' : ' results') : index + 1 + ' of ' + total
}

function Find({ view, query, found, at }: { view: EditorView; query: SearchQuery; found: number[]; at: number }) {
  const [replacing, setReplacing] = useState(false)

  function change(part: Partial<Pick<SearchQuery, 'search' | 'replace' | 'caseSensitive' | 'regexp' | 'wholeWord'>>) {
    const { search, replace, caseSensitive, regexp, wholeWord } = query
    view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search, replace, caseSensitive, regexp, wholeWord, ...part })) })
  }
  function keydown(event: KeyboardEvent) {
    if (runScopeHandlers(view, event.nativeEvent, 'search-panel')) return event.preventDefault()
    if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return
    event.preventDefault()
    if (event.target.name === 'replace') replaceNext(view)
    else (event.shiftKey ? findPrevious : findNext)(view)
  }
  const option = (name: 'caseSensitive' | 'wholeWord' | 'regexp', sign: string, label: string) =>
    <button type="button" className="find-option" aria-label={label} title={label} aria-pressed={query[name]}
      onClick={() => change({ [name]: !query[name] })}>{sign}</button>

  // Focusable, so Escape still works after clicking a button. Buttons don't take focus on a Mac.
  return <div className="find" role="search" aria-label="Find in this file" tabIndex={-1} onKeyDown={keydown}>
    <div className="find-row">
      <IconButton icon={replacing ? 'down' : 'right'} label={replacing ? 'Hide replace' : 'Replace'} aria-expanded={replacing}
        onClick={() => setReplacing(!replacing)} />
      <div className="find-field">
        <input name="search" aria-label="Find" placeholder="Find" autoComplete="off" spellCheck={false} value={query.search}
          onChange={event => change({ search: event.target.value })} />
        {option('caseSensitive', 'Aa', 'Match case')}
        {option('wholeWord', 'ab', 'Whole word')}
        {option('regexp', '.*', 'Use a pattern (regex)')}
      </div>
      <output aria-live="polite">{position(query, found, at)}</output>
      <IconButton icon="up" label="Previous match" disabled={!found.length} onClick={() => findPrevious(view)} />
      <IconButton icon="down" label="Next match" disabled={!found.length} onClick={() => findNext(view)} />
      <IconButton icon="close" label="Close find" onClick={() => { closeSearchPanel(view); view.focus() }} />
    </div>
    {replacing && <div className="find-row replace">
      <div className="find-field">
        <input name="replace" aria-label="Replace with" placeholder="Replace with" autoComplete="off" spellCheck={false}
          value={query.replace} onChange={event => change({ replace: event.target.value })} />
      </div>
      <Button onClick={() => replaceNext(view)}>Replace</Button>
      <Button onClick={() => replaceAll(view)}>All</Button>
    </div>}
  </div>
}

function createPanel(view: EditorView): Panel {
  const dom = document.createElement('div')
  const root = createRoot(dom)
  let counted: { doc: Text; query: SearchQuery; found: number[] } | undefined

  function render() {
    const query = getSearchQuery(view.state)
    const { doc, selection } = view.state
    if (counted?.doc !== doc || !counted.query.eq(query)) counted = { doc, query, found: matches(view, query) }
    root.render(<Find view={view} query={query} found={counted.found} at={selection.main.from} />)
  }
  flushSync(render)
  return {
    dom, top: true,
    mount() { const input = dom.querySelector('input'); input?.focus(); input?.select() },
    update(update) {
      if (update.docChanged || update.selectionSet || update.transactions.some(tr => tr.effects.some(effect => effect.is(setSearchQuery)))) render()
    },
    // React may be rendering when the editor closes, so it lets go of the panel just after.
    destroy() { setTimeout(() => root.unmount()) },
  }
}

export const find = search({ top: true, createPanel })
