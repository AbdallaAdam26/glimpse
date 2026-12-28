import type { BlockContext } from './blockContext'
import { callPathSource } from './callPathSource'

type CallPath = {
  nodes: Array<{ name: string; line: number }>
  edges: Array<{ from: number; to: number; line: number }>
  truncated: boolean
}

export function callPath(path: string, text: string, block: BlockContext): CallPath | null {
  const source = callPathSource(path, text, block)
  if (!source) return null
  const nodes = [{ name: block.name, line: block.line }]
  const edges: CallPath['edges'] = []
  const seen = new Set([block.line])
  let truncated = false
  let frontier = [block.line]
  for (let depth = 0; depth < 2; depth++) {
    const next: number[] = []
    for (const from of frontier) {
      const calls = source.read(from)
      if (!calls || calls.partial) truncated = true
      for (const { line, target } of calls?.sites ?? []) {
        const node = source.target(target)
        if (!node) continue
        const to = node.line
        if (edges.some(edge => edge.from === from && edge.to === to && edge.line === line)) continue
        if (edges.length === 12 || nodes.length === 8 && !seen.has(to)) {
          truncated = true
          continue
        }
        if (!seen.has(to)) {
          seen.add(to)
          nodes.push(node)
          next.push(to)
        }
        edges.push({ from, to, line })
      }
    }
    frontier = next
  }
  return edges.length ? { nodes, edges, truncated } : null
}
