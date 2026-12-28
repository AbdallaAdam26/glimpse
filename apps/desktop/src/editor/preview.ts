import type { syntaxTree } from '@codemirror/language'
import type { Text } from '@codemirror/state'

type Node = ReturnType<typeof syntaxTree>['topNode']

export function earlyExit(node: Node) {
  if (node.name !== 'IfStatement') return false
  const branch = node.getChild('Block') ?? node
  return branch.getChild('ReturnStatement') || branch.getChild('ThrowStatement')
}

export function previewGaps(doc: Text, body: Node) {
  const first = doc.lineAt(body.from).number
  const last = doc.lineAt(body.to).number
  if (last - first <= 4) return []
  if (body.name !== 'Block') {
    return [{ from: doc.line(first + 2).to, to: doc.line(last - 2).to }]
  }
  const lines: number[] = []
  let guard, operation, result
  for (let child = body.firstChild; child; child = child.nextSibling) {
    const line = doc.lineAt(child.from).number
    if (line <= first || line >= last || child.name.endsWith('Comment')) continue
    lines.push(line)
    if (earlyExit(child)) guard ??= line
    else if (child.name === 'ReturnStatement' || child.name === 'ThrowStatement') result = line
    else if (child.name === 'ExpressionStatement' || child.getChild('AwaitExpression') || child.getChild('CallExpression')) {
      operation ??= line
    }
  }
  return lineGaps(doc, first, last, [guard, operation, result, ...lines])
}

export function lineGaps(doc: Text, first: number, last: number, candidates: (number | undefined)[]) {
  const keep = new Set<number>()
  for (const line of candidates) {
    if (line) keep.add(line)
    if (keep.size === 3) break
  }
  const gaps = []
  let previous = first
  for (const line of [...keep, last].sort((a, b) => a - b)) {
    if (line > previous + 1) gaps.push({ from: doc.line(previous).to, to: doc.line(line - 1).to })
    previous = line
  }
  return gaps
}
