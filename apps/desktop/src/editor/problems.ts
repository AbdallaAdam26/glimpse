import type { Text } from '@codemirror/state'
import { languageOf, type Language, type Tree } from './definition'
import type { Node } from './enclosing'

/** A place where the code can't be read, and what to look for. */
export type Problem = { from: number; to: number; message: string }

/** The last item that fits, or -1. */
function last<T>(list: T[], fits: (item: T) => boolean) {
  for (let index = list.length - 1; index >= 0; index--) if (fits(list[index])) return index
  return -1
}

/** Correct code that the parsers are known to trip over. */
function misread(language: Language, error: Node, doc: Text) {
  const around = error.parent?.name ?? ''
  if (language === 'python') return /^Yield/.test(around)
  // Looping over a number, or several types in brackets, came to Go after its parser was written.
  return language === 'go' && (/\bfor\s+range\b/.test(doc.lineAt(error.from).text) ||
    /\[[\w., *]+\]$/.test(doc.sliceString(doc.lineAt(error.from).from, error.from)))
}

const closing: Record<string, string> = { '(': ')', '[': ']', '{': '}' }
const shownAtOnce = 5

type Bracket = { at: number; text: string; indent: number; leads: boolean }

/** Brackets without a partner. */
function loose(brackets: Bracket[]): Problem[] {
  const open: Bracket[] = []
  const problems: Problem[] = []
  const unclosed = ({ at, text }: Bracket) => problems.push({ from: at, to: at + 1, message: '“' + text + '” is never closed.' })
  const count = (list: Bracket[]) => list.reduce((sum, { text }) => sum + (text === '{' ? 1 : text === '}' ? -1 : 0), 0)
  const short = count(brackets) > 0
  for (const bracket of brackets) {
    if (closing[bracket.text]) { open.push(bracket); continue }
    const match = last(open, ({ text }) => closing[text] === bracket.text)
    if (match < 0) {
      problems.push({ from: bracket.at, to: bracket.at + 1, message: '“' + bracket.text + '” has nothing to close.' })
      continue
    }
    // When a brace is missing, the way the code is indented tells which one.
    let partner = match
    if (short && bracket.text === '}' && bracket.leads && open[match].indent > bracket.indent) {
      const level = last(open, ({ text, indent }) => text === '{' && indent === bracket.indent)
      if (level >= 0) partner = level
    }
    open.splice(partner).slice(1).forEach(unclosed)
  }
  open.forEach(unclosed)
  return problems.sort((a, b) => a.from - b.from)
}

/**
 * Finds where the code breaks off, in the order a reader would fix it.
 * `known` holds the lines that couldn't be read when the file was opened. Those are more likely a gap in Glimpse than in the code.
 */
export function problemsIn(doc: Text, tree: Tree, path: string, known?: Set<string>): Problem[] {
  const language = languageOf(path, tree)
  if (!language) return []
  const fresh = ({ from }: Problem) => !known?.has(doc.lineAt(from).text.trim())
  const errors: Node[] = []
  const brackets: Bracket[] = []
  const quotes: Problem[] = []
  function add(at: number, text: string) {
    const line = doc.lineAt(at)
    const indent = /^\s*/.exec(line.text)![0].length
    brackets.push({ at, text, indent, leads: at === line.from + indent })
  }
  tree.iterate({ enter(ref) {
    if (ref.type.isError) errors.push(ref.node)
    if (/^(?:String|StringLiteral|TemplateString|FormatString|CharLiteral|Char)$/.test(ref.name)) {
      const quote = /^(?:[bBuUrRfFL]{0,2})("""|'''|["'`])/.exec(doc.sliceString(ref.from, Math.min(ref.to, ref.from + 6)))
      if (quote && (ref.to - ref.from < quote[0].length + quote[1].length || doc.sliceString(ref.to - quote[1].length, ref.to) !== quote[1])) {
        quotes.push({ from: ref.from, to: Math.min(ref.to, doc.lineAt(ref.from).to), message: 'This text is never closed with ' + quote[1] + '.' })
      }
    }
    // The opening bracket of `#![…]` in Rust is not in the tree.
    if (ref.name === 'InnerAttribute') add(ref.from + 2, '[')
    if (ref.to === ref.from || ref.to - ref.from > 3 || ref.node.firstChild) return
    // Some languages open with more than the bracket itself, as in `${` and `#[`.
    const text = /^[^\w\s"'`()[\]{}]{0,2}([()[\]{}])$/.exec(doc.sliceString(ref.from, ref.to))?.[1]
    if (!text) return
    add(ref.to - 1, text)
  } })
  // Code that can be read from end to end has nothing wrong, however it looks.
  if (!errors.length) return []
  // One missing quote or bracket breaks everything after it, so the cause is shown alone.
  if (quotes.length) return quotes.slice(0, 1)
  // Macros in C can open a bracket in one place and close it in another.
  const unpaired = language === 'c' ? loose(brackets).filter(fresh) : loose(brackets)
  if (unpaired.length) return unpaired.slice(0, shownAtOnce)

  const problems: Problem[] = []
  const lines = new Set<number>()
  // Nested types can end in `>>`, which the Java parser takes for an operator.
  if (language === 'java' && errors.some(({ from, to }) => doc.sliceString(from, to).startsWith('>>'))) return []
  for (const error of errors) {
    if (misread(language, error, doc)) continue
    let { from, to } = error
    let message: string
    if (to > from) {
      to = Math.min(to, doc.lineAt(from).to)
      const text = doc.sliceString(from, to).trim()
      if (!text) continue
      message = '“' + (text.length > 24 ? text.slice(0, 24) + '…' : text) + '” isn’t expected here.'
    } else {
      const before = /\S+\s*$/.exec(doc.sliceString(Math.max(0, from - 400), from))
      if (!before) continue
      const end = from - /\s*$/.exec(before[0])![0].length
      const line = doc.lineAt(end)
      const word = /(?:[\w$]+|[^\w\s$]+)$/.exec(line.text.slice(0, end - line.from))![0]
      from = end - word.length
      to = end
      const heads = language === 'python' && /^\s*(?:if|elif|else|for|while|def|class|try|except|finally|with|match|case|async)\b/.test(line.text)
      message = heads && error.parent?.name === 'Body'
        ? word === ':' ? 'The code under this line needs to be indented.' : 'This line needs a “:” at the end.'
        : 'Something is missing after “' + word + '”.'
    }
    const { number } = doc.lineAt(from)
    if (lines.has(number) || !fresh({ from, to, message })) continue
    lines.add(number)
    problems.push({ from, to, message })
    if (problems.length === shownAtOnce) break
  }
  return problems
}

/** The lines that can't be read in a file as it was opened. */
export function unreadable(doc: Text, tree: Tree): Set<string> {
  const lines = new Set<string>()
  tree.iterate({ enter(ref) {
    if (!ref.type.isError) return
    const line = doc.lineAt(ref.from)
    lines.add(line.text.trim())
    // An error is often noticed on the line after the one it is shown on.
    if (line.number > 1) lines.add(doc.line(line.number - 1).text.trim())
  } })
  lines.delete('')
  return lines
}
