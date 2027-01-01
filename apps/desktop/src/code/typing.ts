import { acceptCompletion, autocompletion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { ensureSyntaxTree } from '@codemirror/language'
import { linter, nextDiagnostic } from '@codemirror/lint'
import { EditorState, Prec, Text } from '@codemirror/state'
import { EditorView, keymap, rectangularSelection } from '@codemirror/view'
import { readingLanguage } from '../editor/languages'
import { problemsIn, unreadable } from '../editor/problems'
import { suggestionsAt, type Suggestion } from '../editor/suggestions'

/** Names to finish a word with, from this file and the ones it imports. */
export function suggestions(path: string, namesIn: (specifier: string) => Promise<Suggestion[]>) {
  async function source(context: CompletionContext): Promise<CompletionResult | null> {
    const { state, pos, explicit } = context
    const tree = ensureSyntaxTree(state, state.doc.length, 50)
    const found = tree && suggestionsAt(state.doc, tree, pos, path, explicit)
    if (!found) return null
    const others = found.file ? await namesIn(found.file.specifier) : []
    const word = state.sliceDoc(found.from, pos)
    if (context.aborted || !explicit && others.some(({ label }) => label === word)) return null
    const options = [...found.options, ...others]
    return options.length ? { from: found.from, options: options.map(({ label, about, boost }) => ({ label, detail: about, boost })) } : null
  }
  return [
    autocompletion({ override: [source], icons: false, maxRenderedOptions: 40 }),
    Prec.high(keymap.of([{ key: 'Tab', run: acceptCompletion }])),
  ]
}

/** Underlines the place where the code breaks off. */
export function problems(path: string, opened: string) {
  let known: Set<string> | undefined
  return [
    linter(({ state }) => {
      const tree = ensureSyntaxTree(state, state.doc.length, 100)
      if (!tree) return []
      if (!known) {
        const doc = Text.of(opened.split(/\r\n?|\n/))
        const reader = readingLanguage(path)
        known = unreadable(doc, ('language' in reader ? reader.language : reader).parser.parse(doc.toString()))
      }
      return problemsIn(state.doc, tree, path, known).map(problem => ({ ...problem, severity: 'error' as const }))
    }, { delay: 800 }),
    keymap.of([{ key: 'F8', run: nextDiagnostic }]),
  ]
}

/** Typing in several places at once: Option-click adds one, and Option-Shift-drag picks a column. */
export const places = [
  EditorState.allowMultipleSelections.of(true),
  EditorView.clickAddsSelectionRange.of(event => event.altKey && !event.shiftKey),
  rectangularSelection({ eventFilter: event => event.altKey && event.shiftKey && event.button === 0 }),
]
