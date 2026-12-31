import { useRef, useState, type KeyboardEvent } from 'react'
import { labels, languages } from './tabWidths'

const terms = {
  'Workspace level': 'folder project default inherit global override reading opening outline summary preview source',
  'Default level': 'reading density startup outline summary preview source opening',
  'Preview lines': 'level 3 body count limit',
  'Font family': 'typography typeface monospace system menlo monaco courier',
  'Text size': 'typography font scale zoom px pixels',
  'Line spacing': 'typography height leading compact standard relaxed',
  Ligatures: 'typography font joined characters',
  'Line numbers': 'editor display gutter relative absolute numbering',
  Whitespace: 'editor display white space trailing spaces invisible characters',
  'Reading width': 'editor display code columns center centered centre centred full 80 100 120 measure viewport',
  'Cursor appearance': 'editor display caret shape style standard wide underline insertion point',
  'Wrap long lines': 'editor display word wrapping text soft wrap',
  'Highlight active line': 'editor display current row cursor caret',
  'Symbol breadcrumbs': 'editor display trail path nested scope navigation file bar class function method',
  'File summaries': 'session all declarations functions methods inline',
  'Block summaries': 'summary function descriptions',
  'Summary placement': 'block inline above declaration bottom line position entire file',
  'Trade-off hints': 'tradeoff tradeoffs trade-offs concern indicator triangle summary evidence f8',
  'Explain style': 'editorial visual interactive examples diagrams walkthrough prose explanation f8',
  'Context side': 'panel sidebar position left right f8 diagram layout',
  'Evidence rows': 'context f8 source list visible count density compact on demand collapsed',
  'Explanation size': 'context f8 prose insights summary font text scale pixels px peek flow',
  'Local explanations only': 'local-only offline privacy private on device hide review ai access session context f8',
  'Peek insights': 'import imported definition explanation strengths trade-offs tradeoffs dependencies context f8',
  'Block treatment': 'minimal separators document plain bordered outlines indentation guides',
  'Focus dimming': 'dim inactive code subtle medium',
  'Auto-close pairs': 'editing auto close autoclose smart pairs brackets braces parentheses quotes',
  'Local completions': 'editing code file symbols autocomplete suggestions declarations ctrl+space control space',
  'Reading keys': 'f6 keyboard shortcuts bindings remap navigation outline summary preview source next previous block browse',
  'OpenCode Go': 'connections subscription cli provider console billing account',
  Profiles: 'named presets save import export portable settings',
  Appearance: 'studio themes colors colours syntax highlighting contrast dark light system bold italic palette background diagrams tokens',
}

type Field = keyof typeof terms
export type ReadingMatch = (label: Field) => boolean

export const readingControls = [
  '.profile-heading button:enabled', '.appearance-toggle:enabled', 'select:enabled', 'input[type=checkbox]:enabled',
  'div:not([hidden]) > .key-toggle', '.connection-toggle',
].join(', ')

export function useReadingSearch(workspace: boolean) {
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const words = query.toLowerCase().match(/\S+/g) ?? []
  function includes(text: string) {
    const tokens = text.toLowerCase().split(' ')
    return words.every(word => tokens.some(token => token.startsWith(word)))
  }
  const fields = (Object.keys(terms) as Field[]).filter(label =>
    (workspace || label !== 'Workspace level') && includes(label + ' ' + terms[label]))
  const matches: ReadingMatch = label => fields.includes(label)
  const tabs = languages.filter(key => includes(labels[key] + ' tab widths tabs indentation size columns inherit'))
  const count = tabs.length + fields.length

  function keydown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.nativeEvent.isComposing) return
    if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f') {
      event.preventDefault()
      input.current?.focus()
      input.current?.select()
    } else if (event.key === 'Escape' && (query || event.target === input.current)) {
      event.preventDefault()
      if (event.repeat) return
      if (!query) return event.currentTarget.close()
      setQuery('')
      input.current?.focus()
    } else if (event.key === 'Enter' && event.target === input.current) {
      event.preventDefault()
      if (words.length && !event.repeat) {
        event.currentTarget.querySelector<HTMLElement>(readingControls)?.focus()
      }
    }
  }

  return { input, query, setQuery, matches, tabs, count, keydown }
}
