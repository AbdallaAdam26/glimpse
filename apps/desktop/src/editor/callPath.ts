import type { BlockContext } from './blockContext'
import { callPathSource } from './callPathSource'

type PathNode = { name: string; line: number; summary?: BlockContext['summary'] }

type CallPath = {
  nodes: PathNode[]
  edges: Array<{ from: number; to: number; line: number }>
  truncated: boolean
}

function addSummary(node: PathNode, fresh: BlockContext | null | undefined) {
  if (!fresh || fresh.partial || fresh.rangesPartial || fresh.name !== node.name || fresh.line !== node.line) return
  const summary = fresh.summary
  if (summary && summary.line >= fresh.line && summary.line <= fresh.endLine) node.summary = summary
}

export function callPath(path: string, text: string, block: BlockContext): CallPath | null {
  const source = callPathSource(path, text, block)
  if (!source) return null
  const nodes: PathNode[] = [{ name: block.name, line: block.line }]
  const edges: CallPath['edges'] = []
  const seen = new Set([block.line])
  let truncated = false
  let frontier = [nodes[0]]
  for (let depth = 0; depth < 2; depth++) {
    const next: PathNode[] = []
    for (const entry of frontier) {
      const from = entry.line
      const calls = source.read(from)
      addSummary(entry, calls?.fresh)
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
          next.push(node)
        }
        edges.push({ from, to, line })
      }
    }
    frontier = next
  }
  for (const node of frontier) addSummary(node, source.context(node.line))
  return edges.length ? { nodes, edges, truncated } : null
}
