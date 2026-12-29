import { javascript } from '@codemirror/lang-javascript'
import { Text } from '@codemirror/state'
import type { Tree } from './enclosing'
import { visitSymbols } from './outline'
import { pythonReader, pythonTree, visitPython } from './pythonStructure'
import { rustReader, rustTree } from './rustLanguage'
import { duplicateRustLines, rustKey, validRustFunction, visitRustScopes } from './rustNoteSymbols'

export const maxCodeLength = 2 * 1024 * 1024
export const pythonMode = 5
export const rustMode = 6

export function symbolLines(doc: Text, tree: Tree) {
  if (tree.length !== doc.length) return null
  const python = pythonTree(tree)
  const rust = rustTree(tree)
  const cursor = tree.cursor()
  let count = 0
  do {
    if (cursor.type.isError || ++count > 150000) return null
    if (rust && cursor.name === 'FunctionItem' && !validRustFunction(doc, cursor.node)) return null
  } while (cursor.next())

  const scopes: Array<{ path: string, end: number, to: number }> = []
  const names = new Map<string, string>()
  const repeated = new Set<string>()
  const blocked = new Set<number>()
  const parents = new Map<string, string>()
  const lines: string[] = ['']
  let invalid = false

  function fillBefore(next: number) {
    while (lines.length < next) {
      while (scopes.length && scopes.at(-1)!.end < lines.length) scopes.pop()
      lines.push(scopes.at(-1)?.path ?? '')
    }
  }

  function add(name: string, from: number, to: number, line: number, end: number, unsupported = false) {
    if (invalid) return
    fillBefore(line)
    while (scopes.length && scopes.at(-1)!.to <= from) {
      if (!python && scopes.at(-1)!.end === line) blocked.add(line)
      scopes.pop()
    }
    const parent = scopes.at(-1)
    const path = parent ? parent.path + (rust ? '::' : '.') + name : name
    if (scopes.length >= 64 || path.length > 1024 || /[\r\n]/.test(path)) {
      invalid = true
      return
    }
    if ((rust || python) && parent) parents.set(path, parent.path)
    if (unsupported) repeated.add(path)
    const key = python ? path.normalize('NFKC') : rust ? rustKey(path) : path
    const previous = names.get(key)
    if (previous !== undefined) {
      repeated.add(previous)
      repeated.add(path)
    } else names.set(key, path)
    scopes.push({ path, end, to })
  }

  if (rust) {
    visitRustScopes(doc, tree, (name, root, item, unsupported) => {
      add(name, root.from, item.to, doc.lineAt(root.from).number, doc.lineAt(item.to - 1).number, unsupported)
    })
  } else if (python) {
    visitPython(doc, tree, (identifier, _, from, to) => {
      const name = doc.sliceString(identifier.from, identifier.to)
      if (!/^[\p{ID_Start}_]\p{ID_Continue}*$/u.test(name)) invalid = true
      add(name, from, to, doc.lineAt(from).number, doc.lineAt(to - 1).number)
    }, true)
  } else {
    visitSymbols(doc, tree, (item, from, to) => add(item.name, from, to, item.line, item.endLine))
  }
  if (invalid) return null
  for (const [path, parent] of parents) {
    if (repeated.has(parent)) repeated.add(path)
  }
  fillBefore(doc.lines + 1)
  if (rust) duplicateRustLines(doc, lines, blocked)
  return { lines, repeated, blocked }
}

export type SymbolLines = NonNullable<ReturnType<typeof symbolLines>>

export function parseSymbols(rows: string[], mode: number) {
  const source = rows.join('\n')
  if (source.length > maxCodeLength) return null
  const parser = mode === rustMode ? rustReader.parser : mode === pythonMode ? pythonReader.parser
    : javascript({ typescript: mode % 2 === 0, jsx: mode > 2 }).language.parser
  const pending = parser.startParse(source)
  const deadline = performance.now() + 75
  while (performance.now() < deadline) {
    const tree = pending.advance()
    if (tree) return symbolLines(Text.of(rows), tree)
  }
  return null
}
