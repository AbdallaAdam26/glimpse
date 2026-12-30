import { redo, undo } from '@codemirror/commands'
import { foldEverything, unfoldEverything } from './readingProgress'
import { openSearchPanel, selectNextOccurrence } from '@codemirror/search'
import type { EditorView } from '@codemirror/view'
import type { LineEdit } from './lineEdits'
import { toggleBlock } from './toggleBlock'

export type EditorAction = 'completeSymbol' | 'copyVisibleSelection' | 'copyExactSelection' | LineEdit |
  'revealCurrentBlock' | 'expandSyntaxSelection' | 'selectCurrentBlock' | 'selectBlockMatches' | 'selectNextOccurrence' | 'find' | 'undo' | 'redo' |
  'nextSyntaxIssue' | 'previousSyntaxIssue' | 'outline' | 'summary' | 'preview' | 'source' |
  'foldAll' | 'unfoldAll' | 'nextBlock' | 'previousBlock' | 'toggleFold' | 'back' | 'forward'

export const levels = { outline: 1, summary: 2, preview: 3, source: 4 } as const
export const levelActions = Object.keys(levels) as Array<keyof typeof levels>
export const commands = {
  find: openSearchPanel, undo, redo, foldAll: foldEverything, unfoldAll: unfoldEverything, toggleFold: toggleBlock,
  selectNextOccurrence(view: EditorView) {
    selectNextOccurrence({
      state: view.state,
      dispatch: tr => view.dispatch({
        selection: tr.newSelection, effects: tr.effects, scrollIntoView: tr.scrollIntoView, userEvent: 'select.search',
      }),
    })
  },
}
