import type { Text } from '@codemirror/state'
import { supportedCallScope } from './callers'
import { contextBindings } from './contextBindings'
import { describe, type Node, type Tree } from './enclosing'
import { rustCalls } from './rustCalls'
import { rustTree } from './rustLanguage'
import { pythonCallSites } from './pythonCalls'
import { bodyRange, pythonTree } from './pythonStructure'

type Group = { identifiers: Node[], from: number, to: number }
type Lookup = (selected: Node) => Group | undefined
const limit = 128
export const maxReferenceLength = 128000

export function safeTree(doc: Text, tree: Tree) {
  if (tree.length !== doc.length || doc.length > maxReferenceLength) return false
  const cursor = tree.cursor()
  let count = 0, depth = 0
  for (;;) {
    if (++count > 25000 || cursor.type.isError || depth > 96) return false
    if (cursor.name === 'VariableName' && cursor.to - cursor.from === 4 &&
        doc.sliceString(cursor.from, cursor.to) === 'eval' && cursor.node.parent?.name === 'CallExpression') return false
    if (cursor.firstChild()) {
      depth++
      continue
    }
    while (!cursor.nextSibling()) {
      if (!cursor.parent()) return true
      depth--
    }
  }
}

function pythonReferences(doc: Text, tree: Tree): Lookup | undefined {
  const sites = pythonCallSites(doc, tree)
  if (!sites) return
  const groups = new Map<string, Node[]>()
  for (const { name, node, owner } of sites.references) {
    const { id } = sites.definitions.get(name)!
    if (!owner && node.from < id.from) continue
    const group = groups.get(name) ?? [id]
    if (group.length <= limit + 1) group.push(node)
    groups.set(name, group)
  }
  return selected => {
    const identifiers = groups.get(doc.sliceString(selected.from, selected.to))
    const fn = identifiers?.[0].parent
    const body = fn?.getChild('Body')
    const range = body && bodyRange(doc, body)
    if (identifiers && fn && range) return { identifiers, from: fn.from, to: range.to }
  }
}

export function functionReferences(doc: Text, tree: Tree): Lookup | undefined {
  if (rustTree(tree)) {
    const links = rustCalls(doc, tree)
    if (links) return selected => links.references.get(selected.from)
    return
  }
  if (!safeTree(doc, tree)) return
  if (pythonTree(tree)) return pythonReferences(doc, tree)
  const bindings = contextBindings(doc, tree)
  if (bindings.invalid || bindings.unsafe || bindings.partial) return
  return selected => {
    const name = doc.sliceString(selected.from, selected.to)
    const sites = bindings.sites(name)
    if (!sites || sites.length > limit) return
    const target = bindings.resolve(selected)?.target
    const declaration = target && describe(target)
    const id = declaration?.name
    if (!declaration || !id || doc.sliceString(id.from, id.to) !== name) return
    const calls = sites.filter(site => supportedCallScope(site) && bindings.resolve(site)?.target?.from === declaration.fn.from)
    return { identifiers: [id, ...calls], from: declaration.start, to: declaration.end }
  }
}

export function verifiedGroup(lookup: Lookup, selected: Node) {
  const group = lookup(selected)
  if (!group || group.identifiers.length > limit + 1) return
  const index = group.identifiers.findIndex(node => node.from === selected.from && node.to === selected.to)
  if (index >= 0) return { ...group, index }
}
