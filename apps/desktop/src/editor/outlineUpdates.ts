import { ensureSyntaxTree } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import { outline, type OutlineItem } from './outline'

export function outlineUpdates(publish: (items: OutlineItem[]) => void) {
  let pending: ReturnType<typeof setTimeout> | undefined

  function cancel() {
    clearTimeout(pending)
  }

  function refresh(state: EditorState) {
    cancel()
    const tree = ensureSyntaxTree(state, state.doc.length, 8)
    if (tree) publish(outline(state.doc, tree))
    else pending = setTimeout(() => refresh(state), 16)
  }

  return { refresh, cancel }
}
