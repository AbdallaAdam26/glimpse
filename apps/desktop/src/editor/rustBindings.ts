import type { Text } from '@codemirror/state'
import { completeBlock } from './completeBlock'
import type { Node, Tree } from './enclosing'
import { nestedRustScope } from './rustFacts'
import { rustKey, validRustFunction } from './rustNoteSymbols'

type FunctionSite = { fn: Node, id: Node, name: string, calls: Node[] }
const namedItems = new Set(['ConstItem', 'StaticItem', 'StructItem', 'UnionItem', 'EnumItem', 'TraitItem', 'TypeItem', 'ModItem'])

function freeFunction(doc: Text, fn: Node, id: Node, name: string): FunctionSite | undefined {
  const body = fn.getChild('Block')
  if (!body || name.length > 100 || !validRustFunction(doc, fn)) return
  const start = doc.lineAt(fn.from).from
  if (fn.from - start > 512 || doc.sliceString(start, fn.from).trim()) return
  const calls = rustDirectCalls(doc, fn, id, body)
  if (calls) return { fn, id, name, calls }
}

export function rustDirectCalls(doc: Text, fn: Node, id: Node, body: Node) {
  const shadowed = new Set<string>()
  const calls: Node[] = []
  const asyncFn = !!fn.getChild('async')
  let unsafe = false
  fn.cursor().iterate(ref => {
    if (unsafe) return false
    if (ref.name === 'FunctionItem' && ref.from === fn.from) return
    if (ref.name === 'BoundIdentifier' && ref.from !== id.from) {
      shadowed.add(rustKey(doc.sliceString(ref.from, ref.to)))
    }
    if (ref.name === 'ClosureExpression' || ref.name === 'AsyncBlock' || ref.name === 'ConstBlock') return false
    if (ref.name === 'UseDeclaration' || ref.name === 'InnerAttribute' || ref.name === 'SelfParameter' ||
        (ref.name === 'await' && !asyncFn) || nestedRustScope(ref.node)) {
      unsafe = true
      return false
    }
    if (ref.name !== 'CallExpression' || ref.from < body.from) return
    const head = ref.node.firstChild
    if (head?.name === 'Identifier' && head.to - head.from <= 100) calls.push(head)
  })
  if (!unsafe) return calls.filter(call => !shadowed.has(rustKey(doc.sliceString(call.from, call.to))))
}

export function rustFreeFunctions(doc: Text, tree: Tree) {
  if (doc.length !== tree.length || !completeBlock(tree.topNode)) return
  const sites = new Map<string, FunctionSite>()
  const seen = new Set<string>()
  for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
    if (node.name.endsWith('Comment') || node.name === 'ImplItem') continue
    if (node.name !== 'FunctionItem' && !namedItems.has(node.name)) return
    const id = node.getChild('BoundIdentifier') ?? node.getChild('TypeIdentifier')
    if (!id || seen.size >= 2048) return
    const name = doc.sliceString(id.from, id.to)
    const key = rustKey(name)
    if (seen.has(key)) {
      sites.delete(key)
      continue
    }
    seen.add(key)
    if (node.name !== 'FunctionItem') continue
    if (!node.getChild('Block')) return
    const site = freeFunction(doc, node, id, name)
    if (site) sites.set(key, site)
  }
  return sites
}
