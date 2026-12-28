import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import type { Node, Tree } from './enclosing'
import { rustFreeFunctions } from './rustBindings'
import { rustKey } from './rustNoteSymbols'

type Definition = { fn: Node, name: string }
type Incoming = { callers: NonNullable<BlockContext['callers']>, partial: boolean }
type Group = { identifiers: Node[], from: number, to: number }

function build(doc: Text, tree: Tree) {
  const sites = rustFreeFunctions(doc, tree)
  if (!sites) return
  const targets = new Map<number, number>()
  const incoming = new Map<number, Incoming>()
  const references = new Map<number, Group>()
  const definitions = new Map<number, Set<Definition>>()
  for (const owner of sites.values()) {
    const direct = new Set<Definition>()
    for (const call of owner.calls) {
      const target = sites.get(rustKey(doc.sliceString(call.from, call.to)))
      if (!target) continue
      const { fn, id } = target
      if (fn.from !== owner.fn.from) direct.add(target)
      targets.set(call.from, doc.lineAt(fn.from).number)
      const group = references.get(id.from) ?? { identifiers: [id], from: fn.from, to: fn.to }
      group.identifiers.push(call)
      references.set(id.from, group)
      references.set(call.from, group)
      const entry: Incoming = incoming.get(fn.from) ?? { callers: [], partial: false }
      const line = doc.lineAt(call.from).number
      if (entry.callers.at(-1)?.line === line) continue
      if (entry.callers.length === 12) entry.partial = true
      else entry.callers.push({ name: owner.name, line })
      incoming.set(fn.from, entry)
    }
    if (direct.size) definitions.set(owner.fn.from, direct)
  }
  return { targets, incoming, references, definitions }
}

const cache = new WeakMap<Tree, { doc: Text, index: ReturnType<typeof build> }>()

export function rustCalls(doc: Text, tree: Tree) {
  const saved = cache.get(tree)
  if (saved?.doc === doc) return saved.index
  const index = build(doc, tree)
  cache.set(tree, { doc, index })
  return index
}
