import type { Text } from '@codemirror/state'
import { flowLabel, flowPosition, guardFlow } from './branchFlow'
import type { Node } from './enclosing'

function parameterNames(doc: Text, fn: Node) {
  const params = fn.getChild('ParamList')
  if (!params || params.to - params.from > 320) return
  const names = new Set<string>()
  params.cursor().iterate(node => {
    if (node.name === 'VariableDefinition') names.add(doc.sliceString(node.from, node.to))
  })
  return names
}

export function bindingFlow(doc: Text, fn: Node, statements: Node[]) {
  const branches = statements.filter(node => node.name !== 'VariableDeclaration')
  const count = statements.length - branches.length
  if (!count || count > 4) return
  const names = parameterNames(doc, fn)
  if (!names) return
  const flow = guardFlow(doc, branches)
  if (!flow) return

  let index = 0
  for (const node of statements) {
    if (node.name !== 'VariableDeclaration') {
      index++
      continue
    }
    const guard = flow.guards[index]
    const id = node.getChild('VariableDefinition')
    const label = flowLabel(doc, node)
    if (!guard || !id || !label || node.firstChild?.name !== 'const') return
    const name = doc.sliceString(id.from, id.to)
    if (names.has(name)) return
    names.add(name)
    const args = node.getChild('CallExpression')?.getChild('ArgList')
    for (const comma of args?.getChildren(',') ?? []) {
      if (comma.prevSibling?.name === '(' || comma.prevSibling?.name === ',') return
    }
    guard.before ??= []
    guard.before.push({ label, ...flowPosition(doc, node) })
  }
  return flow
}
