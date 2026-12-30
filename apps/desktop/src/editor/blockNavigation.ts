import { ensureSyntaxTree } from '@codemirror/language'
import type { EditorSelection, Text } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { outlineColumn, visitSymbols, type OutlineItem } from './outline'
import { revealPosition } from './navigation'

type Block = { from: number, line: number }
type Direction = 1 | -1

function neighbors<T extends { line: number }>(blocks: T[], line: number, atOrBefore: (block: T) => boolean) {
  let low = 0, high = blocks.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (atOrBefore(blocks[mid])) low = mid + 1
    else high = mid
  }
  if (blocks[low - 1]?.line === line) return { previous: low - 2, next: low }
  if (blocks[low]?.line === line) return { previous: low - 1, next: low + 1 }
  return { previous: low - 1, next: low }
}

export function blockAvailability(items: OutlineItem[], line: number, column: number) {
  const { previous, next } = neighbors(items, line, item =>
    item.line < line || item.line === line && outlineColumn(item) <= column)
  return { previous: previous >= 0, next: next < items.length }
}

export function releaseInactiveSelection(view: EditorView) {
  if (view.hasFocus) return
  const content = view.contentDOM
  const selection = content.ownerDocument.getSelection()
  if (selection && content.contains(selection.anchorNode) && content.contains(selection.focusNode)) {
    selection.removeAllRanges()
  }
}

export function blockNavigation() {
  let indexed: Text | undefined
  let blocks: Block[] = []
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: { doc: Text, selection: EditorSelection, steps: Direction[] } | undefined

  function cancel() {
    clearTimeout(timer)
    pending = undefined
  }

  function move(view: EditorView, direction: Direction, select: (index: number) => void) {
    const { doc, selection } = view.state
    if (pending?.doc === doc && pending.selection.eq(selection)) {
      pending.steps.push(direction)
      return
    }
    cancel()
    const steps = [direction]
    pending = { doc, selection, steps }
    function read() {
      if (view.state.doc !== doc || !selection.eq(view.state.selection)) return cancel()
      if (indexed !== doc) {
        const tree = ensureSyntaxTree(view.state, doc.length, 8)
        if (!tree) {
          timer = setTimeout(read, 16)
          return
        }
        blocks = []
        visitSymbols(doc, tree, (item, from) => blocks.push({ line: item.line, from }))
        indexed = doc
      }
      pending = undefined
      let target: number | undefined
      for (const step of steps) {
        const { head } = view.state.selection.main
        const { previous, next } = neighbors(blocks, doc.lineAt(head).number, block => block.from <= head)
        const index = step === 1 ? next : previous
        if (!blocks[index]) continue
        target = index
        if (view.state.readOnly) releaseInactiveSelection(view)
        revealPosition(view, blocks[index].from)
      }
      if (target !== undefined) select(target)
    }
    read()
  }

  return { move, cancel }
}
