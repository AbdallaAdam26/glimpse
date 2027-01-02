import { highlightingFor, language } from '@codemirror/language'
import type { ChangeSpec, EditorState, Text } from '@codemirror/state'
import { highlightTree } from '@lezer/highlight'
import type { Client, Seen } from '../tools/client'
import { readMarkup, type Markup, type Position, type TextEdit, type WorkspaceEdit } from '../tools/protocol'

/** What the editor needs to ask a language tool about the open file. */
export type Assist = {
  client: Client; uri: string; identifier: string
  /** `seen` is what the program knew when it was asked. */
  edit: (edit: WorkspaceEdit, label: string, seen: Seen) => Promise<boolean>
  uses: (at: Position, name: string) => void
  tell: (text: string) => void
}

export function fromPosition(doc: Text, { line, character }: Position) {
  if (line >= doc.lines) return doc.length
  const row = doc.line(line + 1)
  return Math.min(row.to, row.from + character)
}

export function toPosition(doc: Text, at: number): Position {
  const line = doc.lineAt(at)
  return { line: line.number - 1, character: at - line.from }
}

export const toChanges = (doc: Text, edits: readonly TextEdit[]): ChangeSpec[] => edits.map(({ range, newText }) =>
  ({ from: fromPosition(doc, range.start), to: fromPosition(doc, range.end), insert: newText }))

export function wordAt(state: EditorState, at: number) {
  const word = state.wordAt(at)
  return word && /[\p{L}\p{N}_$]/u.test(state.sliceDoc(word.from, word.to)) ? word : null
}

/** Puts code in an element with the editor's own colors. Everything is added as text, never as markup. */
export function showCode(state: EditorState, code: string) {
  const dom = document.createElement('code')
  dom.className = 'hint-code'
  const reader = state.facet(language)
  let done = 0
  const plain = (to: number) => { if (to > done) dom.append(code.slice(done, to)); done = to }
  if (reader && code.length < 4000) {
    highlightTree(reader.parser.parse(code), { style: tags => highlightingFor(state, tags) }, (from, to, className) => {
      plain(from)
      const part = document.createElement('span')
      part.className = className
      part.textContent = code.slice(from, to)
      dom.append(part)
      done = to
    })
  }
  plain(code.length)
  return dom
}

export function showWords(text: string) {
  return text.split(/\n{2,}/).map(paragraph => {
    const dom = document.createElement('p')
    for (const [index, part] of paragraph.replace(/\n(?![-*•\d])/g, ' ').split('`').entries()) {
      if (index % 2) dom.append(Object.assign(document.createElement('code'), { textContent: part }))
      else dom.append(part)
    }
    return dom
  })
}

/** Documentation as page elements, kept short enough to read at a glance. */
export function showMarkup(state: EditorState, value: Markup | undefined) {
  return readMarkup(value).slice(0, 8).flatMap(part => 'code' in part ? [showCode(state, part.code)] : showWords(part.text.slice(0, 1600)))
}
