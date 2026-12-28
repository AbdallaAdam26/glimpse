import type { syntaxTree } from '@codemirror/language'
import type { Text } from '@codemirror/state'

export type PreviewLines = 1 | 2 | 3 | 4 | 5

export function previewLimit(value?: PreviewLines): PreviewLines {
  return value === 1 || value === 2 || value === 4 || value === 5 ? value : 3
}

type Node = ReturnType<typeof syntaxTree>['topNode']

export function earlyExit(node: Node) {
  if (node.name !== 'IfStatement') return false
  const branch = node.getChild('Block') ?? node
  return branch.getChild('ReturnStatement') || branch.getChild('ThrowStatement')
}

export function previewGaps(doc: Text, body: Node, limit: PreviewLines) {
  const first = doc.lineAt(body.from).number
  const last = doc.lineAt(body.to).number
  if (last - first <= limit + 1) return []
  if (body.name !== 'Block') {
    const front = Math.ceil(limit / 2)
    return [{ from: doc.line(first + front).to, to: doc.line(last - 1 - (limit - front)).to }]
  }
  const lines: number[] = []
  let guard, operation, result
  for (let child = body.firstChild; child; child = child.nextSibling) {
    const line = doc.lineAt(child.from).number
    if (line <= first || line >= last || child.name.endsWith('Comment')) continue
    if (lines.length < limit && lines.at(-1) !== line) lines.push(line)
    if (earlyExit(child)) guard ??= line
    else if (child.name === 'ReturnStatement' || child.name === 'ThrowStatement') result = line
    else if (child.name === 'ExpressionStatement' || child.getChild('AwaitExpression') || child.getChild('CallExpression')) {
      operation ??= line
    }
  }
  return lineGaps(doc, first, last, [guard, operation, result, ...lines], limit)
}

export function lineGaps(doc: Text, first: number, last: number, candidates: (number | undefined)[], limit: PreviewLines) {
  const keep = new Set<number>()
  for (const line of candidates) {
    if (line) keep.add(line)
    if (keep.size === limit) break
  }
  const gaps = []
  let previous = first
  for (const line of [...keep, last].sort((a, b) => a - b)) {
    if (line > previous + 1) gaps.push({ from: doc.line(previous).to, to: doc.line(line - 1).to })
    previous = line
  }
  return gaps
}
