import { ensureSyntaxTree } from '@codemirror/language'
import type { EditorState, Text } from '@codemirror/state'
import { maxBlockLength } from './completeBlock'
import type { OutlineItem } from './outline'
import { symbolIndex } from './symbolTrail'

export function symbolTrailUpdates(publish: (items: OutlineItem[]) => void) {
  let head = 0
  let indexed: Text | undefined
  let lookup: ReturnType<typeof symbolIndex>
  let previous: OutlineItem[] | undefined
  let pending: ReturnType<typeof setTimeout> | undefined

  function report(items: OutlineItem[]) {
    if (previous?.length === items.length && previous.every(({ name, kind, line, endLine }, i) =>
      name === items[i].name && kind === items[i].kind && line === items[i].line && endLine === items[i].endLine)) return
    previous = items
    publish(items)
  }

  function refresh(state: EditorState) {
    const { doc } = state
    head = state.selection.main.head
    if (doc === indexed) return report(lookup?.(head) ?? [])
    clearTimeout(pending)
    indexed = doc
    lookup = undefined
    if (doc.length > maxBlockLength) return report([])

    function build(retries: number) {
      const tree = ensureSyntaxTree(state, doc.length, 6)
      if (!tree) {
        if (retries) pending = setTimeout(() => build(retries - 1), 16)
        return report([])
      }
      lookup = symbolIndex(doc, tree)
      report(lookup?.(head) ?? [])
    }
    build(4)
  }

  function cancel() {
    clearTimeout(pending)
    indexed = lookup = previous = undefined
  }

  return { refresh, cancel }
}
