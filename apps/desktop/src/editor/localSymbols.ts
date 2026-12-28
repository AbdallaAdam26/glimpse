import { ensureSyntaxTree, foldedRanges } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import { completeBlock, maxBlockLength } from './completeBlock'
import { visitSymbols } from './outline'

const identifier = /^(?:r#|#)?[$_\p{ID_Start}][$\p{ID_Continue}\u200c\u200d]*$/u
const fragment = /(?:r#|#)?[$\p{ID_Continue}\u200c\u200d]*$/u

export function completionRange(state: EditorState) {
  const { doc, selection } = state
  if (state.readOnly || doc.length > maxBlockLength || selection.ranges.length !== 1 || !selection.main.empty) return
  const to = selection.main.head
  if (/^[$\p{ID_Continue}\u200c\u200d]/u.test(state.sliceDoc(to, to + 2))) return
  const prefix = fragment.exec(state.sliceDoc(Math.max(0, to - 130), to))![0]
  if (prefix.length > 128) return
  const from = to - prefix.length
  let hidden = false
  foldedRanges(state).between(from, to, (a, b) => {
    if (a < to && b > from) hidden = true
  })
  if (!hidden) return { from, to, prefix }
}

export function localSymbols(state: EditorState, prefix: string) {
  const { doc } = state
  const tree = ensureSyntaxTree(state, doc.length, 12)
  if (!tree || tree.length !== doc.length || !completeBlock(tree.topNode)) return []
  const names = new Set<string>()
  visitSymbols(doc, tree, ({ name }) => {
    if (names.size < 100 && name.length <= 128 && name !== prefix && name.startsWith(prefix) &&
        identifier.test(name)) names.add(name)
  })
  return Array.from(names)
}
