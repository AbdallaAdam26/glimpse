import type { CompletionContext, CompletionResult } from '@codemirror/autocomplete'
import { syntaxTree } from '@codemirror/language'

const name = /[\p{L}_$][\p{L}\p{N}_$-]*[\p{L}\p{N}_$]|[\p{L}_$][\p{L}\p{N}_$]*/gu
const textLimit = 300_000
const optionLimit = 200

/** Words this file and the other open ones already use. It works for every language, known or not. */
export function wordsIn(context: CompletionContext, others: readonly string[]): CompletionResult | null {
  const { state, pos, explicit } = context
  const line = state.doc.lineAt(pos)
  const dashes = /(?:^|[\s"'`#.([{:;,>])[\p{L}_$][\p{L}\p{N}_$]*(?:-[\p{L}\p{N}_$]*)+$/u.test(line.text.slice(0, pos - line.from))
  const word = (dashes ? /[\p{L}_$][\p{L}\p{N}_$-]*$/u : /[\p{L}\p{N}_$]*$/u).exec(line.text.slice(0, pos - line.from))?.[0] ?? ''
  if (/^\d/.test(word) || !explicit && word.length < 2) return null
  if (!explicit && /comment/i.test(syntaxTree(state).resolveInner(pos, -1).name)) return null
  const counts = new Map<string, number>()
  const start = word.toLowerCase()
  const read = (text: string, worth: number, skip?: number) => {
    for (const { 0: found, index } of text.slice(0, textLimit).matchAll(name)) {
      if (index === skip || found.length < 3) continue
      for (const part of found.includes('-') && !dashes ? found.split('-') : [found]) {
        if (part.length > 2 && part.toLowerCase().startsWith(start)) counts.set(part, (counts.get(part) ?? 0) + worth)
      }
    }
  }
  read(state.doc.sliceString(0), 4, pos - word.length)
  for (const text of others) read(text, 1)
  // A finished word leaves Enter free to start a new line.
  if (!explicit && counts.has(word)) return null
  const options = [...counts].sort((a, b) => b[1] - a[1]).slice(0, optionLimit)
    .map(([label, count], index) => ({ label, detail: count >= 4 ? 'in this file' : 'in an open file', boost: Math.max(-50, 20 - index) }))
  return options.length ? { from: pos - word.length, options, validFor: dashes ? /^[\p{L}\p{N}_$-]*$/u : /^[\p{L}\p{N}_$]*$/u } : null
}
