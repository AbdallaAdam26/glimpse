import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { Node } from './enclosing'

export type PythonClause = { kind: 'clause'; label: string; line: number; from: number; description: string }
const clauses = new WeakMap<BlockContext, PythonClause[] | null>()

function collect(doc: Text, statement: Node, result: PythonClause[]) {
  const children: Node[] = []
  for (let node = statement.firstChild; node; node = node.nextSibling) {
    if (children.length >= 256) return false
    if (node.name !== 'Comment') children.push(node)
  }
  function add(node: Node, description: string) {
    result.push({ kind: 'clause', label: node.name, from: node.from, line: doc.lineAt(node.from).number, description })
  }

  const [start, body] = children
  if (start?.name !== 'try' || body?.name !== 'Body') return false
  let i = 2
  let bare = false
  let starred: boolean | undefined
  while (children[i]?.name === 'except') {
    const keyword = children[i++]
    const group = children[i]?.name === '*'
    if (bare || starred !== undefined && starred !== group || result.length >= 32) return false
    starred = group
    if (group) i++
    const type = children[i]
    bare = type?.name === 'Body'
    if (bare) {
      if (group) return false
      add(keyword, 'Bare exception handler')
    } else {
      if (!type?.type.is('Expression')) return false
      const name = type.name === 'VariableName' && type.to - type.from <= 48
        ? doc.sliceString(type.from, type.to) : undefined
      const handler = group ? 'Exception group handler' : 'Exception handler'
      add(keyword, name ? handler + ' for ' + name : handler)
      i++
      if (children[i]?.name === 'as') {
        if (children[i + 1]?.name !== 'VariableName') return false
        i += 2
      }
    }
    if (children[i++]?.name !== 'Body') return false
  }
  const handlers = starred !== undefined
  if (handlers && children[i]?.name === 'else' && children[i + 1]?.name === 'Body') i += 2
  const final = children[i]?.name === 'finally'
  if (final && children[i + 1]?.name === 'Body') {
    add(children[i], 'Finally clause')
    i += 2
  }
  if (i !== children.length || !handlers && !final) return false
  add(start, handlers ? 'Try block with exception handling' : 'Try block with a finally clause')
  return result.length <= 32
}

export function rememberExceptions(block: BlockContext, doc: Text, statements: Node[]) {
  const result: PythonClause[] = []
  const valid = statements.every(statement => collect(doc, statement, result))
  clauses.set(block, valid ? result : null)
}

export function pythonExceptionSteps(block: BlockContext) {
  const result = clauses.get(block)
  return result === undefined ? [] : result
}
