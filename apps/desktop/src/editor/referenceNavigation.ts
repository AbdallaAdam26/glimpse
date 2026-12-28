import { keymap, type EditorView } from '@codemirror/view'
import { revealPosition } from './navigation'
import { referenceAtCaret } from './referenceHighlights'

function navigate(view: EditorView, direction: 'definition' | 'nextCall') {
  const reference = referenceAtCaret(view)
  if (!reference) return false
  const { identifiers, index } = reference
  const target = direction === 'definition' ? identifiers[0] : identifiers[index + 1] ?? identifiers[1]
  if (!target || target === identifiers[index]) return false
  revealPosition(view, target.from)
  return true
}

export const referenceNavigation = keymap.of([
  { key: 'F12', run: view => navigate(view, 'definition') },
  { key: 'Shift-F12', run: view => navigate(view, 'nextCall') },
])
