import { redo, undo } from '@codemirror/commands'
import { foldAll } from '@codemirror/language'
import { openSearchPanel } from '@codemirror/search'
import { toggleBlock } from './toggleBlock'

export type EditorAction = 'outline' | 'summary' | 'preview' | 'source' | 'find' | 'undo' | 'redo' |
  'foldAll' | 'nextBlock' | 'previousBlock' | 'toggleFold' | 'back' | 'forward'

export const levels = { outline: 1, summary: 2, preview: 3, source: 4 } as const
export const levelActions = Object.keys(levels) as Array<keyof typeof levels>
export const commands = { find: openSearchPanel, undo, redo, foldAll, toggleFold: toggleBlock }
