import { ensureSyntaxTree } from '@codemirror/language'
import type { EditorState, Text } from '@codemirror/state'
import { anchorMode, lineAnchor, maxLines, maxTextLength, type NoteAnchor } from './noteAnchor'
import { maxCodeLength, pythonMode, rustMode, symbolLines, type SymbolLines } from './noteSymbols'

export function anchorUpdates(path: string, publish: (anchor: NoteAnchor | null) => void) {
  const mode = anchorMode(path)
  let pending: ReturnType<typeof setTimeout> | undefined
  let indexed: Text | undefined
  let scopes: SymbolLines | null = null
  let lastLine = 0

  function cancel() {
    clearTimeout(pending)
    indexed = undefined
    scopes = null
    lastLine = 0
  }

  function refresh(state: EditorState) {
    clearTimeout(pending)
    const { doc } = state
    const line = doc.lineAt(state.selection.main.head)
    if (doc === indexed && line.number === lastLine) return
    if (doc.lines > maxLines || doc.length > (mode ? maxCodeLength : maxTextLength) || !line.text.trim()) {
      lastLine = 0
      publish(null)
      return
    }

    function read() {
      if (mode && doc !== indexed) {
        const tree = ensureSyntaxTree(state, doc.length, 6)
        if (!tree) {
          pending = setTimeout(read, 16)
          return false
        }
        scopes = symbolLines(doc, tree)
      }
      indexed = doc
      lastLine = line.number
      const symbol = scopes?.lines[line.number] ?? ''
      const scoped = mode === pythonMode || mode === rustMode
      if (mode && (!scopes || scopes.blocked.has(line.number) || (scoped && scopes.repeated.has(symbol)))) publish(null)
      else publish(lineAnchor(line.number, line.text, symbol, mode))
      return true
    }
    if (!read()) {
      lastLine = 0
      publish(null)
    }
  }

  return { refresh, cancel }
}
