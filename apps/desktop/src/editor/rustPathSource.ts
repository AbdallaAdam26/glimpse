import type { BlockContext } from './blockContext'
import { maxBlockLength } from './completeBlock'
import { matchesSnapshot } from './contextSnapshot'
import type { Node } from './enclosing'
import { parseSource } from './parseModule'
import { rustCalls } from './rustCalls'
import { rustContext } from './rustContext'
import { rustReader } from './rustLanguage'

type Match = (block: BlockContext, fresh: BlockContext) => boolean | undefined

export function rustPathSource(path: string, text: string, block: BlockContext, current: Match) {
  if (block.kind !== 'function' || block.sourceRanges?.filter(range => range?.kind === 'block').length !== 1) return
  const parsed = parseSource(text, rustReader.parser)
  if (!parsed || parsed.doc.length > maxBlockLength || /[\uD800-\uDFFF]/u.test(parsed.source)) return
  const { tree, doc } = parsed
  if (!matchesSnapshot(block, path, doc, true)) return
  const links = rustCalls(doc, tree)
  if (!links) return
  const { references } = links

  const declarations = new Map<number, Node | null>()
  for (let item = tree.topNode.firstChild; item; item = item.nextSibling) {
    if (item.name.endsWith('Comment')) continue
    const line = doc.lineAt(item.from).number
    declarations.set(line, declarations.has(line) || item.name !== 'FunctionItem' ? null : item)
  }

  function target(line: number) {
    const fn = declarations.get(line)
    if (!fn) return
    const id = fn.getChild('BoundIdentifier')
    if (id && references.get(id.from)?.from === fn.from) {
      return { name: doc.sliceString(id.from, id.to), line }
    }
  }

  function context(line: number) {
    const fn = declarations.get(line)
    if (fn) return rustContext(doc, fn, block.revision, tree)
  }

  function read(line: number) {
    const fresh = context(line)
    if (!fresh || line === block.line && (!current(block, fresh) || block.partial !== fresh.partial)) return
    const sites: { line: number, target: number }[] = []
    let partial = fresh.partial
    for (const fact of fresh.facts) {
      if (fact.kind !== 'call' || !fact.targetLine) continue
      if (declarations.get(fact.targetLine)) sites.push({ line: fact.line, target: fact.targetLine })
      else partial = true
    }
    return { fresh, sites, partial }
  }

  return { read, target, context }
}
