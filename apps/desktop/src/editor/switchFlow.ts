import type { Text } from '@codemirror/state'
import type { BranchFlow } from './branchFlow'
import type { Node } from './enclosing'

type ReadExit = (doc: Text, node: Node) => BranchFlow['fallback'] | undefined

function literalKey(node: Node, text: string) {
  if (node.name === 'String' && !/[\\\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(text)) {
    return 'string:' + text.slice(1, -1)
  }
  if (node.name === 'Number' && /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(text)) return 'number:' + Number(text)
  if (node.name === 'BooleanLiteral' || node.name === 'null') return text
}

function next(node: Node) {
  let sibling = node.nextSibling
  while (sibling?.name.endsWith('Comment')) sibling = sibling.nextSibling
  return sibling
}

export function switchFlow(doc: Text, statement: Node, exit: ReadExit): BranchFlow | undefined {
  const name = statement.getChild('ParenthesizedExpression')?.firstChild?.nextSibling
  if (name?.name !== 'VariableName' || name.nextSibling?.name !== ')' || name.to - name.from > 100) return
  const subject = doc.sliceString(name.from, name.to)
  if (!/^[$_\p{ID_Start}][$\p{ID_Continue}]*$/u.test(subject)) return
  const open = statement.getChild('SwitchBody')?.firstChild
  if (open?.name !== '{') return
  const guards: BranchFlow['guards'] = []
  const seen = new Set<string>()
  let label = next(open)
  while (label) {
    const action = next(label)
    if (!action || action.name !== 'ReturnStatement' && action.name !== 'ThrowStatement') return
    const result = exit(doc, action)
    if (!result) return
    result.column = action.from - doc.line(result.line).from
    if (label.name === 'DefaultLabel') {
      if (!guards.length || next(action)?.name !== '}') return
      return { form: 'switch', subject, guards, fallback: result }
    }
    if (label.name !== 'CaseLabel' || guards.length === 4) return
    const keyword = label.firstChild
    const test = keyword?.nextSibling
    if (keyword?.name !== 'case' || !test || test.nextSibling?.name !== ':' || test.to - test.from > 100) return
    const condition = doc.sliceString(test.from, test.to)
    const key = literalKey(test, condition)
    if (key === undefined || seen.has(key)) return
    seen.add(key)
    const line = doc.lineAt(keyword.from)
    guards.push({ condition, line: line.number, column: keyword.from - line.from, exit: result })
    label = next(action)
  }
}
