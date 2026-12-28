import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { Node } from './enclosing'

type DefaultFact = { kind: 'default'; line: number; label: '??' | '||'; from: number }
const defaults = new WeakMap<BlockContext, DefaultFact[]>()

function valueExpression(operator: Node) {
  const expression = operator.parent
  if (expression?.name !== 'BinaryExpression') return false
  const left = expression.firstChild
  const right = expression.lastChild
  if (!left || !right || left.name === 'BinaryExpression' || right.name === 'BinaryExpression') return false
  let parent = expression.parent
  while (parent?.name === 'ParenthesizedExpression') parent = parent.parent
  return parent?.name === 'ReturnStatement' || parent?.name === 'VariableDeclaration' ||
    parent?.name === 'ArrowFunction' || parent?.name === 'AssignmentExpression' && !!parent.getChild('Equals')
}

export function rememberDefaults(block: BlockContext, doc: Text, operators: Node[]) {
  const facts: DefaultFact[] = []
  for (const operator of operators) {
    const label = doc.sliceString(operator.from, operator.to)
    if ((label !== '??' && label !== '||') || !valueExpression(operator)) continue
    facts.push({ kind: 'default', line: doc.lineAt(operator.from).number, from: operator.from, label })
  }
  if (facts.length) defaults.set(block, facts)
}

export function walkthroughDefaults(block: BlockContext) {
  return defaults.get(block) ?? []
}
