import type { BlockContext } from './blockContext'
import type { Bindings } from './contextBindings'
import { isFunction, type Enclosing, type Node } from './enclosing'
import { directCallee } from './callers'
import { earlyExit } from './preview'

type SourceFact = Pick<BlockContext['facts'][number], 'kind' | 'targetLine' | 'targetOffset'> & { from: number, to: number, nameEnd?: number }
const limit = 32

export function sourceFacts({ fn, body }: Enclosing, bindings: Bindings) {
  const facts: SourceFact[] = []
  const imports = new Set<number>()
  const calls: Node[] = []
  const operators: Node[] = []
  const tries: Node[] = []
  const loops: Node[] = []
  let partial = bindings.partial || bindings.unsafe
  let visited = 0
  const scan = fn.cursor()
  let descend = true

  function add(kind: SourceFact['kind'], node: Node, to = node.to, target?: Pick<SourceFact, 'targetLine' | 'targetOffset'>) {
    const fact: SourceFact = { kind, from: node.from, to }
    if (target?.targetLine !== undefined) {
      fact.targetLine = target.targetLine
      fact.targetOffset = target.targetOffset
    }
    facts.push(fact)
    return fact
  }

  while (scan.next(descend) && scan.from < fn.to) {
    if (++visited > 25000 || facts.length > limit) {
      partial = true
      break
    }
    const node = scan.node
    descend = !isFunction(node) && node.name !== 'ClassDeclaration' && node.name !== 'ClassExpression'
    if (!descend) {
      for (const fact of facts) {
        if (fact.from < node.from && fact.to > node.from) fact.to = node.from
      }
      continue
    }
    if (node.type.isError) {
      if (node.from <= body.from) return null
      partial = true
      continue
    }
    switch (node.name) {
      case 'ForStatement':
      case 'WhileStatement':
        if (loops.length < limit) loops.push(node)
        break
      case 'TryStatement':
        if (tries.length < limit) tries.push(node)
        break
      case 'LogicOp':
        if (node.from >= body.from && operators.length < limit) operators.push(node)
        break
      case 'VariableName':
      case 'JSXIdentifier': {
        if (node.name === 'JSXIdentifier' && node.parent?.name !== 'JSXOpenTag' && node.parent?.name !== 'JSXSelfClosingTag') break
        const source = bindings.resolve(node)?.imported
        if (source && !imports.has(source.from)) {
          imports.add(source.from)
          add('import', source)
        }
        break
      }
      case 'DynamicImport': add('import', node); break
      case 'AwaitExpression': add('await', node); break
      case 'ReturnStatement': add('return', node); break
      case 'ThrowStatement': add('throw', node); break
      case 'IfStatement': {
        const test = node.getChild('ParenthesizedExpression')
        if (test && earlyExit(node)) add('guard', node, test.to)
        break
      }
      case 'CallExpression': {
        const callee = node.firstChild
        if (!callee || callee.type.isError) break
        calls.push(node)
        const base = directCallee(node)
        const target = base ? bindings.resolve(base) : undefined
        const fact = add('call', node, callee.to, target)
        if (base && target?.targetLine) fact.nameEnd = base.to
      }
    }
  }
  return {
    calls, operators, tries, loops,
    ranges: facts.sort((a, b) => a.from - b.from).slice(0, limit),
    partial: partial || facts.length > limit,
  }
}
