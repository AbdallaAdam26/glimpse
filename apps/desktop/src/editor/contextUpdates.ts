import { ensureSyntaxTree } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import { blockContext, type BlockContext } from './blockContext'
import { contextBindings, type Bindings } from './contextBindings'
import { pythonTree } from './pythonStructure'
import { pythonAt, pythonContext } from './pythonContext'
import { enclosing } from './enclosing'

export function contextUpdates(path: string, publish: (value: BlockContext | null) => void) {
  const stub = /\.pyi$/i.test(path)
  let revision = 0
  let pending: ReturnType<typeof setTimeout> | undefined
  let bindings: Bindings | undefined
  let last: { from: number, to: number } | undefined

  function cancel() {
    clearTimeout(pending)
    bindings = last = undefined
  }

  function changed() {
    revision++
    cancel()
  }

  function refresh(state: EditorState) {
    clearTimeout(pending)
    function read() {
      const tree = ensureSyntaxTree(state, state.doc.length, 6)
      if (!tree) {
        pending = setTimeout(read, 16)
        return false
      }
      const head = state.selection.main.head
      if (pythonTree(tree)) {
        const fn = pythonAt(tree, state.doc, head)
        if (!fn || last?.from !== fn.from || last.to !== fn.to) {
          last = fn && { from: fn.from, to: fn.to }
          publish(fn ? pythonContext(state.doc, fn, revision, tree, stub) : null)
        }
        return true
      }
      const current = enclosing(tree, state.doc, head)
      if (!current) {
        last = undefined
        publish(null)
      } else if (last?.from !== current.fn.from || last?.to !== current.fn.to) {
        bindings ??= contextBindings(state.doc, tree)
        last = { from: current.fn.from, to: current.fn.to }
        publish(blockContext(state.doc, current, bindings, revision))
      }
      return true
    }
    if (!read()) {
      last = undefined
      publish(null)
    }
  }

  return { refresh, changed, cancel }
}
