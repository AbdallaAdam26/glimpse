import { javascript } from '@codemirror/lang-javascript'
import { Text } from '@codemirror/state'
import type { Tree } from './enclosing'
import { visitSymbols } from './outline'

export const maxCodeLength = 2 * 1024 * 1024

export function symbolLines(doc: Text, tree: Tree) {
  const cursor = tree.cursor()
  let count = 0
  do {
    if (cursor.type.isError || ++count > 150000) return null
  } while (cursor.next())

  const scopes: Array<{ path: string, end: number, to: number }> = []
  const names = new Set<string>()
  const repeated = new Set<string>()
  const lines: string[] = ['']
  let invalid = false

  function fillBefore(next: number) {
    while (lines.length < next) {
      while (scopes.length && scopes.at(-1)!.end < lines.length) scopes.pop()
      lines.push(scopes.at(-1)?.path ?? '')
    }
  }

  visitSymbols(doc, tree, (item, from, to) => {
    if (invalid) return
    fillBefore(item.line)
    while (scopes.length && scopes.at(-1)!.to <= from) scopes.pop()
    const parent = scopes.at(-1)
    const path = parent ? parent.path + '.' + item.name : item.name
    if (scopes.length >= 64 || path.length > 1024 || /[\r\n]/.test(path)) {
      invalid = true
      return
    }
    if (names.has(path)) repeated.add(path)
    names.add(path)
    scopes.push({ path, end: item.endLine, to })
  })
  if (invalid) return null
  fillBefore(doc.lines + 1)
  return { lines, repeated }
}

export type SymbolLines = NonNullable<ReturnType<typeof symbolLines>>

export function parseSymbols(rows: string[], mode: number) {
  const source = rows.join('\n')
  if (source.length > maxCodeLength) return null
  const parser = javascript({ typescript: mode % 2 === 0, jsx: mode > 2 }).language.parser
  const pending = parser.startParse(source)
  const deadline = performance.now() + 75
  while (performance.now() < deadline) {
    const tree = pending.advance()
    if (tree) return symbolLines(Text.of(rows), tree)
  }
  return null
}
