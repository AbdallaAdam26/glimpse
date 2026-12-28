import { ensureSyntaxTree } from '@codemirror/language'
import type { EditorState, Text } from '@codemirror/state'
import { blockContext, type BlockContext } from './blockContext'
import { contextBindings, type Bindings } from './contextBindings'
import { pythonTree } from './pythonStructure'
import { pythonAt, pythonContext, pythonNavigation } from './pythonContext'
import { rustTree } from './rustLanguage'
import { rustAt, rustContext } from './rustContext'
import { supportsContext } from './languages'
import { enclosing } from './enclosing'

const snapshots = new WeakMap<BlockContext, { path: string, doc: Text, revision: number }>()

export function matchesSnapshot(block: BlockContext, path: string, doc: Text) {
  const saved = snapshots.get(block)
  return !saved || (saved.path === path && saved.revision === block.revision && saved.doc.eq(doc))
}

export function contextUpdates(path: string, publish: (value: BlockContext | null) => void) {
  const stub = /\.pyi$/i.test(path)
  let revision = 0
  let pending: ReturnType<typeof setTimeout> | undefined
  let bindings: Bindings | undefined
  let navigation: ReturnType<typeof pythonNavigation> | undefined
  let last: { from: number, to: number } | undefined

  function cancel() {
    clearTimeout(pending)
    bindings = navigation = last = undefined
  }

  function changed() {
    revision++
    cancel()
  }

  function refresh(state: EditorState) {
    clearTimeout(pending)
    if (!supportsContext(path)) return publish(null)
    function report(block: BlockContext | null) {
      if (block) snapshots.set(block, { path, doc: state.doc, revision })
      publish(block)
    }
    function read() {
      const tree = ensureSyntaxTree(state, state.doc.length, 6)
      if (!tree) {
        pending = setTimeout(read, 16)
        return false
      }
      const head = state.selection.main.head
      if (rustTree(tree)) {
        const fn = rustAt(tree, state.doc, head)
        if (!fn || last?.from !== fn.from || last.to !== fn.to) {
          last = fn && { from: fn.from, to: fn.to }
          report(fn ? rustContext(state.doc, fn, revision) : null)
        }
        return true
      }
      if (pythonTree(tree)) {
        const fn = pythonAt(tree, state.doc, head)
        if (!fn || last?.from !== fn.from || last.to !== fn.to) {
          last = fn && { from: fn.from, to: fn.to }
          if (fn && !stub) navigation ??= pythonNavigation(state.doc, tree, path)
          report(fn ? pythonContext(state.doc, fn, revision, tree, stub, navigation) : null)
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
        report(blockContext(state.doc, current, bindings, revision))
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
