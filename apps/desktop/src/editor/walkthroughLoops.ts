import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { Node } from './enclosing'

type Loop = { kind: 'clause'; label: string; from: number; line: number; description: string }
const loops = new WeakMap<BlockContext, Loop[]>()

export function rememberLoops(block: BlockContext, doc: Text, statements: Node[]) {
  const steps: Loop[] = []
  for (const statement of statements) {
    const label = statement.name === 'ForStatement' ? 'for' : 'while'
    const keyword = statement.getChild(label)
    if (!keyword) continue
    const from = keyword.from
    steps.push({ kind: 'clause', label, from, line: doc.lineAt(from).number,
      description: label === 'for' ? 'For loop' : 'While loop' })
  }
  if (steps.length) loops.set(block, steps)
}

export function walkthroughLoops(block: BlockContext) {
  return loops.get(block) ?? []
}
