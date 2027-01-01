import { ensureSyntaxTree } from '@codemirror/language'
import { linter, nextDiagnostic, previousDiagnostic } from '@codemirror/lint'
import { EditorState, Prec, Text } from '@codemirror/state'
import { EditorView, keymap, rectangularSelection } from '@codemirror/view'
import { readingLanguage } from '../editor/languages'
import { problemsIn, unreadable } from '../editor/problems'

/** Underlines the place where the code breaks off. */
export function problems(path: string, opened: string) {
  let known: Set<string> | undefined
  return linter(({ state }) => {
    const tree = ensureSyntaxTree(state, state.doc.length, 100)
    if (!tree) return []
    if (!known) {
      const doc = Text.of(opened.split(/\r\n?|\n/))
      const reader = readingLanguage(path)
      known = unreadable(doc, ('language' in reader ? reader.language : reader).parser.parse(doc.toString()))
    }
    return problemsIn(state.doc, tree, path, known).map(problem => ({ ...problem, severity: 'error' as const }))
  }, { delay: 800 })
}

export const problemKeys = keymap.of([{ key: 'F8', run: nextDiagnostic, shift: previousDiagnostic }])

/** Typing in several places at once: Option-click adds one, and Option-Shift-drag picks a column. */
export const places = [
  EditorState.allowMultipleSelections.of(true),
  EditorView.clickAddsSelectionRange.of(event => event.altKey && !event.shiftKey),
  rectangularSelection({ eventFilter: event => event.altKey && event.shiftKey && event.button === 0 }),
]
