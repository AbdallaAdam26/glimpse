import { defaultKeymap, selectParentSyntax } from '@codemirror/commands'
import type { EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { supportsReading } from './languages'
import { prepareSelection } from './textTarget'

export function expandSyntaxSelection(state: EditorState, path: string) {
  if (!supportsReading(path) || state.selection.ranges.length !== 1) return
  let target = state.selection
  const expanded = selectParentSyntax({ state, dispatch: tr => { target = tr.newSelection } })
  if (!expanded) return
  const { from, to } = target.main
  const range = state.selection.main
  if (from < 0 || to > state.doc.length || from > range.from || to < range.to || to - from <= range.to - range.from) return
  return prepareSelection(state, target)
}

export function editingKeymap(path: string) {
  if (!supportsReading(path)) return defaultKeymap
  function expand(view: EditorView) {
    if (view.compositionStarted) return false
    if (view.state.selection.ranges.length !== 1) return selectParentSyntax(view)
    const apply = expandSyntaxSelection(view.state, path)
    if (!apply) return false
    apply(view)
    return true
  }
  return defaultKeymap.map(binding => binding.run === selectParentSyntax ? { ...binding, run: expand } : binding)
}
