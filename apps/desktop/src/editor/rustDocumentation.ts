import type { Text } from '@codemirror/state'
import type { Node } from './enclosing'

function style(doc: Text, node: Node) {
  const prefix = doc.sliceString(node.from, Math.min(node.from + 4, node.to))
  if (node.name === 'LineComment' && /^\/\/\/(?!\/)/.test(prefix)) return 'line'
  if (node.name === 'BlockComment' && /^\/\*\*[^*/]/.test(prefix) &&
      doc.sliceString(node.to - 2, node.to) === '*/') return 'block'
}

export function rustDocumentation(doc: Text, root: Node) {
  const last = root.prevSibling
  if (!last) return
  const parts: string[] = []
  let from = root.from
  for (let node: Node | null = last; node; node = node.prevSibling) {
    const kind = style(doc, node)
    if (!kind || doc.lineAt(from).number - doc.lineAt(node.to).number > 1) break
    if (last.to - node.from > 32768 || parts.length >= 256) return { partial: true } as const
    const line = doc.lineAt(node.from)
    if (node.from - line.from > 2048 || /\S/.test(doc.sliceString(line.from, node.from))) break
    const raw = doc.sliceString(node.from + 3, kind === 'block' ? node.to - 2 : node.to)
    parts.push(kind === 'line' ? raw.replace(/^ /, '') : raw.replace(/^[ \t]*\* ?/gm, '').trim())
    from = node.from
  }
  if (!parts.length) return
  const text = parts.reverse().join('\n').trim()
  return { from, to: last.to, text, partial: false } as const
}
