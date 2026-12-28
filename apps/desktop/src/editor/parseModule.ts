import { javascript } from '@codemirror/lang-javascript'
import type { Language } from '@codemirror/language'
import { Text } from '@codemirror/state'
import { sourceExtension } from './modulePaths'

export function parseModule(text: string, path: string) {
  if (typeof path !== 'string' || !sourceExtension.test(path) || /\.d\.[cm]?ts$/i.test(path)) return
  const parser = javascript({ typescript: /\.[cm]?tsx?$/i.test(path), jsx: /x$/i.test(path) }).language.parser
  return parseSource(text, parser)
}

export function parseSource(text: string, parser: Language['parser']) {
  if (typeof text !== 'string' || !text || text.length > 256000 || text.includes('\0')) return
  const source = text.replace(/\r\n?/g, '\n')
  const pending = parser.startParse(source)
  const deadline = performance.now() + 50
  while (performance.now() < deadline) {
    const tree = pending.advance()
    if (!tree) continue
    let count = 0
    let depth = 0
    let invalid = false
    tree.iterate({
      enter(node) {
        if (invalid || ++count > 100000 || depth >= 128 || node.type.isError) {
          invalid = true
          return false
        }
        depth++
      },
      leave() { depth-- },
    })
    if (invalid || tree.length !== source.length) return
    return { tree, source, doc: Text.of(source.split('\n')) }
  }
}
