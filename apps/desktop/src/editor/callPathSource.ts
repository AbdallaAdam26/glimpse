import { blockContext, type BlockContext } from './blockContext'
import { directCallee } from './callers'
import { contextBindings } from './contextBindings'
import { sourceFacts } from './contextFacts'
import { matchesSnapshot } from './contextSnapshot'
import { describe, type Node } from './enclosing'
import { isRust } from './languages'
import { rustPathSource } from './rustPathSource'
import { parseModule, parseSource } from './parseModule'
import { pythonContext, pythonNavigation } from './pythonContext'
import { pythonReader } from './pythonStructure'
import { qualifiedBlocks } from './qualifiedBlocks'

function current(block: BlockContext, fresh: BlockContext) {
  const before = block.sourceRanges?.find(range => range?.kind === 'block')
  const after = fresh.sourceRanges?.find(range => range.kind === 'block')
  return before && after && before.from === after.from && before.to === after.to &&
    before.line === after.line && before.endLine === after.endLine &&
    block.name === fresh.name && block.kind === fresh.kind && block.signature === fresh.signature &&
    block.line === fresh.line && block.endLine === fresh.endLine && block.facts.length === fresh.facts.length &&
    fresh.facts.every((fact, i) => {
      const old = block.facts[i]
      return old?.kind === fact.kind && old.line === fact.line && old.label === fact.label && old.targetLine === fact.targetLine
    })
}

export function callPathSource(path: string, text: string, block: BlockContext) {
  if (typeof path !== 'string' || !block || !Number.isSafeInteger(block.revision) || block.revision < 0 ||
      !Array.isArray(block.facts) || block.facts.length > 32 || !Array.isArray(block.sourceRanges) ||
      block.sourceRanges.length > 17) return
  if (isRust(path)) return rustPathSource(path, text, block, current)
  const python = /\.py$/i.test(path)
  const parsed = python ? parseSource(text, pythonReader.parser) : parseModule(text, path)
  if (!parsed || !matchesSnapshot(block, path, parsed.doc)) return
  const { tree, doc, source } = parsed
  const blocks = qualifiedBlocks(tree, source, python)
  if (!blocks) return
  const bindings = python ? undefined : contextBindings(doc, tree)
  if (bindings?.unsafe || bindings?.partial || bindings?.invalid) return
  const navigation = python ? pythonNavigation(doc, tree, path) : undefined
  if (python && !navigation?.calls) return

  const declarations = new Map<number, Node | null>()
  const targets = new Map<number, { name: string; line: number }>()
  for (const fn of blocks.values()) {
    const owner = python ? undefined : describe(fn)
    const line = doc.lineAt(owner?.start ?? fn.from).number
    const name = python ? fn.getChild('VariableName') : owner?.name
    if (declarations.has(line) || !name || name.to - name.from > 100) {
      declarations.set(line, null)
      continue
    }
    declarations.set(line, fn)
    targets.set(python ? line : fn.from, { name: source.slice(name.from, name.to), line })
  }

  function inspect(line: number) {
    const fn = declarations.get(line)
    if (!fn) return
    if (navigation) return { fresh: pythonContext(doc, fn, block.revision, tree, false, navigation) }
    const owner = describe(fn)
    if (!bindings || !owner?.name) return
    const facts = sourceFacts(owner, bindings)
    return { fresh: blockContext(doc, owner, bindings, block.revision, facts), facts }
  }

  function read(line: number) {
    const result = inspect(line)
    if (!result?.fresh) return
    const { fresh, facts } = result
    if (line === block.line && !current(block, fresh)) return
    const sites: { line: number; target: number }[] = []
    if (navigation) {
      for (const fact of fresh.facts) {
        if (fact.kind === 'call' && fact.targetLine) sites.push({ line: fact.line, target: fact.targetLine })
      }
      return { fresh, sites, partial: fresh.partial }
    }
    if (!bindings || !facts) return
    for (const call of facts.calls) {
      const callee = directCallee(call)
      const target = callee && bindings.resolve(callee)?.target
      if (target) sites.push({ line: doc.lineAt(call.from).number, target: target.from })
    }
    return { fresh, sites, partial: facts.partial }
  }

  function target(address: number) {
    const node = targets.get(address)
    if (node && declarations.get(node.line)) return node
  }

  return { read, target, context: (line: number) => inspect(line)?.fresh }
}
