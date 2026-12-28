import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { Node } from './enclosing'
import { nestedRustScope } from './rustFacts'

export type RustStep = { kind: 'rust'; label: '?' | '=>'; line: number; from: number; description: string }
const observations = new WeakMap<BlockContext, RustStep[]>()

function directOperand(node: Node) {
  if (!node.firstChild || node.to - node.from > 2048) return false
  const cursor = node.cursor()
  let count = 0
  while (cursor.next() && cursor.from < node.to) {
    if (++count > 256 || nestedRustScope(cursor.node) || cursor.name === 'TryBlock') return false
  }
  return true
}

export function rememberRustSteps(block: BlockContext, doc: Text, nodes: Node[]) {
  const steps: RustStep[] = []
  function add(label: RustStep['label'], from: number, description: string) {
    if (doc.sliceString(from, from + label.length) !== label) return
    steps.push({ kind: 'rust', label, line: doc.lineAt(from).number, from, description })
  }

  for (const node of nodes) {
    let parent = node.parent
    while (parent && parent.name !== 'FunctionItem' && parent.name !== 'TryBlock') parent = parent.parent
    if (parent?.name !== 'FunctionItem') continue
    if (node.name === 'TryExpression') {
      if (directOperand(node)) add('?', node.to - 1, 'Possible early exit via ?')
      continue
    }
    const arrow = node.getChild('=>')
    if (!arrow || node.parent?.name !== 'MatchBlock' || node.getChild('Attribute')) continue
    const description = node.getChild('Guard') ? 'Guarded match arm'
      : node.firstChild?.name === '_' ? 'Wildcard match arm' : 'Match arm'
    add('=>', arrow.from, description)
  }
  if (steps.length) observations.set(block, steps)
}

export function rustWalkthrough(block: BlockContext) {
  return observations.get(block) ?? []
}
