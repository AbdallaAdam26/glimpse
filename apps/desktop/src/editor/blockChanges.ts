import { blockContext, type BlockContext } from './blockContext'
import { contextBindings } from './contextBindings'
import { matchesSnapshot } from './contextUpdates'
import { describe, type Node } from './enclosing'
import { isPython, isRust } from './languages'
import { parseModule, parseSource } from './parseModule'
import { pythonContext } from './pythonContext'
import { pythonReader } from './pythonStructure'
import { qualifiedBlocks } from './qualifiedBlocks'
import { qualifiedRustBlocks } from './qualifiedRustBlocks'
import { rustContext } from './rustContext'
import { rustReader } from './rustLanguage'

type Facts = BlockContext['facts']
type Summary = NonNullable<BlockContext['summary']>
type Changes = { added: Facts, removed: Facts, summaries?: { saved: Summary, current: Summary } }
type Parsed = NonNullable<ReturnType<typeof parseSource>>

function unmatched(facts: Facts, other: Facts) {
  const counts = new Map<string, number>()
  const key = (fact: Facts[number]) => fact.kind + ':' + fact.label
  for (const fact of other) counts.set(key(fact), (counts.get(key(fact)) ?? 0) + 1)
  return facts.filter(fact => {
    const count = counts.get(key(fact))
    if (!count) return true
    counts.set(key(fact), count - 1)
    return false
  })
}

function evidence({ doc, tree }: Parsed, fn: Node, stub: boolean) {
  if (fn.name === 'FunctionItem') return rustContext(doc, fn, 0, tree)
  if (fn.name === 'FunctionDefinition') return pythonContext(doc, fn, 0, tree, stub)
  const owner = describe(fn)
  return owner && blockContext(doc, owner, contextBindings(doc, tree), 0)
}

function complete(block: BlockContext | null) {
  if (!block || block.partial || block.rangesPartial || !Array.isArray(block.sourceRanges) ||
      block.sourceRanges.length > 17 || !Array.isArray(block.facts) || block.facts.length > 32) return
  const ranges = block.sourceRanges.filter(range => range?.kind === 'block')
  if (ranges.length === 1) return ranges[0]
}

function matches(block: BlockContext, fresh: BlockContext) {
  const a = complete(block), b = complete(fresh)
  return a && b && a.from === b.from && a.to === b.to && a.line === b.line && a.endLine === b.endLine &&
    block.name === fresh.name && block.kind === fresh.kind && block.signature === fresh.signature &&
    block.line === fresh.line && block.endLine === fresh.endLine && block.facts.length === fresh.facts.length &&
    fresh.facts.every((fact, i) => {
      const seen = block.facts[i]
      return seen?.kind === fact.kind && seen.label === fact.label && seen.line === fact.line &&
        seen.targetLine === fact.targetLine
    })
}

function citedSummary(block: BlockContext) {
  const summary = block.summary
  if (summary?.text.trim() && Number.isSafeInteger(summary.line) &&
      summary.line >= block.line && summary.line <= block.endLine) return summary
}

export function blockChanges(path: string, original: string, current: string, block: BlockContext): Changes | null {
  const range = complete(block)
  if (!range || typeof path !== 'string' || !Number.isSafeInteger(block.revision) || block.revision < 0) return null
  const python = isPython(path)
  const stub = /\.pyi$/i.test(path)
  const rust = isRust(path)
  const parser = rust ? rustReader.parser : python ? pythonReader.parser : undefined
  const parse = (text: string) => parser ? parseSource(text, parser) : parseModule(text, path)
  const declarations = ({ doc, tree, source }: Parsed) =>
    rust ? qualifiedRustBlocks(doc, tree) : qualifiedBlocks(tree, source, python)
  const now = parse(current)
  if (!now || !matchesSnapshot(block, path, now.doc)) return null
  const blocks = declarations(now)
  if (!blocks) return null
  for (const [key, fn] of blocks) {
    if (fn.from < range.from || fn.to <= range.from || fn.from >= range.to) continue
    const fresh = evidence(now, fn, stub)
    if (!fresh || !matches(block, fresh)) return null
    const before = parse(original)
    if (!before) return null
    const prior = declarations(before)?.get(key)
    if (!prior) return null
    const old = evidence(before, prior, stub)
    if (!old || !complete(old) || old.kind !== fresh.kind || old.name !== fresh.name) return null
    const changes: Changes = { added: unmatched(fresh.facts, old.facts), removed: unmatched(old.facts, fresh.facts) }
    const saved = citedSummary(old)
    const updated = citedSummary(fresh)
    if (saved && updated && saved.text !== updated.text) changes.summaries = { saved, current: updated }
    return changes
  }
  return null
}
