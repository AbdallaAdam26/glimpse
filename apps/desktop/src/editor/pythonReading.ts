import type { Text } from '@codemirror/state'
import type { Node, Tree } from './enclosing'
import { lineGaps, type PreviewLines } from './preview'
import { docstring, visitPython } from './pythonStructure'

type Fold = (from: number, to: number) => void

export function pythonSentence(text: string) {
  const match = /^(?:[ru])?("""|'''|"|')([\s\S]*)\1$/i.exec(text)
  if (!match) return ''
  const prose = match[2].trim().split(/\n\s*\n/)[0].replace(/\s+/g, ' ')
  const sentence = prose.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? prose
  return sentence.length <= 160 ? sentence : ''
}

function preview(doc: Text, body: Node, first: number, last: number, fold: Fold, limit: PreviewLines) {
  if (last - first <= limit) return
  const lines: number[] = []
  let guard, operation, result
  for (let node = body.firstChild; node; node = node.nextSibling) {
    if (node.name === 'Comment' || node.name === ':') continue
    const line = doc.lineAt(node.from).number
    if (line <= first) continue
    if (lines.length < limit && lines.at(-1) !== line) lines.push(line)
    const branch = node.name === 'IfStatement' && node.getChild('Body')
    if (branch && (branch.getChild('ReturnStatement') || branch.getChild('RaiseStatement'))) guard ??= line
    else if (node.name === 'ReturnStatement' || node.name === 'RaiseStatement') result = line
    else if (node.getChild('AwaitExpression') || node.getChild('CallExpression')) operation ??= line
  }
  for (const gap of lineGaps(doc, first, last + 1, [guard, operation, result, ...lines], limit)) fold(gap.from, gap.to)
}

export function pythonReading(doc: Text, tree: Tree, level: 2 | 3, fold: Fold, limit: PreviewLines, parsed = 0) {
  let covered = 0
  visitPython(doc, tree, (_, kind, from, to, body) => {
    if (to <= parsed || from < covered) return
    let start = body.from + 1
    const comment = docstring(body)
    if (comment && comment.to - comment.from <= 2048 && pythonSentence(doc.sliceString(comment.from, comment.to))) {
      fold(comment.from, comment.to)
      start = comment.to
    }
    if (kind === 'class') return
    covered = to
    if (level === 2) fold(start, to)
    else preview(doc, body, doc.lineAt(start).number, doc.lineAt(to).number, fold, limit)
  })
}
