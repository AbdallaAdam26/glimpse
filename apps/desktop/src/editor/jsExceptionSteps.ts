import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { Node } from './enclosing'

type Clause = { kind: 'clause'; label: string; line: number; from: number; description: string }
const clauses = new WeakMap<BlockContext, Clause[] | null>()

export function rememberJsExceptions(block: BlockContext, doc: Text, statements: Node[]) {
  const result: Clause[] = []
  function add(keyword: Node, description: string) {
    result.push({ kind: 'clause', label: keyword.name, from: keyword.from, line: doc.lineAt(keyword.from).number, description })
  }

  for (const statement of statements) {
    const start = statement.getChild('try')
    const handler = statement.getChild('CatchClause')?.getChild('catch')
    const cleanup = statement.getChild('FinallyClause')?.getChild('finally')
    if (!start || !handler && !cleanup) {
      clauses.set(block, null)
      return
    }
    add(start, handler ? 'Try block with exception handling' : 'Try block with a finally clause')
    if (handler) add(handler, 'Exception handler')
    if (cleanup) add(cleanup, 'Finally clause')
  }
  clauses.set(block, result.length <= 32 ? result.sort((a, b) => a.from - b.from) : null)
}

export function jsExceptionSteps(block: BlockContext) {
  const result = clauses.get(block)
  return result === undefined ? [] : result
}
