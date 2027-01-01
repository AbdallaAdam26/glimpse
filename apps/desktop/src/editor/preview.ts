import type { syntaxTree } from '@codemirror/language'

type Node = ReturnType<typeof syntaxTree>['topNode']

export function earlyExit(node: Node) {
  if (node.name !== 'IfStatement') return false
  const branch = node.getChild('Block') ?? node
  return branch.getChild('ReturnStatement') || branch.getChild('ThrowStatement')
}
