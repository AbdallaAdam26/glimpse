import { ensureSyntaxTree } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import { blockContext, type BlockContext } from './blockContext'
import { contextBindings, type Bindings } from './contextBindings'
import { pythonTree } from './pythonStructure'
import { pythonAt, pythonContext, pythonNavigation } from './pythonContext'
import { rustTree } from './rustLanguage'
import { rustAt, rustContext } from './rustContext'
import { supportsContext } from './languages'
import { translatedLanguage } from './moreLanguages'
import { translatedAt, translatedContext } from './translatedContext'
import { enclosing } from './enclosing'
import { rememberContext } from './contextSnapshot'

export { matchesSnapshot } from './contextSnapshot'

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
      if (block) rememberContext(block, path, state.doc)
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
          report(fn ? rustContext(state.doc, fn, revision, tree) : null)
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
      const language = translatedLanguage(tree)
      if (language) {
        const fn = translatedAt(state.doc, tree, language, head)
        if (!fn || last?.from !== fn.node.from || last?.to !== fn.node.to) {
          last = fn && { from: fn.node.from, to: fn.node.to }
          report(fn ? translatedContext(state.doc, tree, language, fn, revision) : null)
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
