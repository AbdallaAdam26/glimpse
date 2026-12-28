import { ensureSyntaxTree } from '@codemirror/language'
import type { EditorSelection, Text } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { visitSymbols } from './outline'
import { revealPosition } from './navigation'

type Block = { from: number, line: number }
type Direction = 1 | -1

function neighbor(blocks: Block[], head: number, line: number, direction: Direction) {
  let low = 0, high = blocks.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (blocks[mid].from <= head) low = mid + 1
    else high = mid
  }
  if (blocks[low - 1]?.line === line) return low - 1 + direction
  if (blocks[low]?.line === line) return low + direction
  return direction === 1 ? low : low - 1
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
      let head = selection.main.head
      let target: number | undefined
      for (const step of steps) {
        const index = neighbor(blocks, head, doc.lineAt(head).number, step)
        if (!blocks[index]) continue
        target = index
        head = blocks[index].from
      }
      if (target === undefined) return
      revealPosition(view, head)
      select(target)
    }
    read()
  }

  return { move, cancel }
}
