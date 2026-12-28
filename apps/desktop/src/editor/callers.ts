import type { Text } from '@codemirror/state'
import { describe, isFunction, type Enclosing, type Node } from './enclosing'

export function directCallee(call: Node) {
  const callee = call.firstChild
  const base = callee?.name === 'InstantiationExpression' ? callee.firstChild : callee
  return base?.name === 'VariableName' ? base : null
}

export function supportedCallScope(callee: Node) {
  for (let parent = callee.parent; parent; parent = parent.parent) {
    if (parent.name === 'EnumBody' || parent.name === 'NamespaceDeclaration' ||
        parent.name === 'AmbientDeclaration') return false
  }
  return true
}

function callerName(doc: Text, callee: Node) {
  let node = callee.parent
  for (let depth = 0; node && depth < 64; depth++, node = node.parent) {
    if (node.name === 'ClassBody' || node.name === 'StaticBlock') return
    if (!isFunction(node)) continue
    const owner = describe(node)
    if (!owner?.name || !owner.nameEnd || owner.nameEnd - owner.name.from > 100) return
    return doc.sliceString(owner.name.from, owner.nameEnd)
  }
}

export function callerIndex(doc: Text) {
  const references = new Map<string, Node[]>()

  function record(call: Node) {
    const callee = directCallee(call)
    if (!callee || callee.to - callee.from > 128) return
    const key = doc.sliceString(callee.from, callee.to)
    const sites = references.get(key) ?? []
    if (sites.length < 129) sites.push(callee)
    references.set(key, sites)
  }

  function find(block: Enclosing, resolve: (node: Node) => { target?: Node } | undefined) {
    const callers: Array<{ name: string, line: number }> = []
    if (!block.name || resolve(block.name)?.target?.from !== block.fn.from) return { callers, partial: false }
    const key = doc.sliceString(block.name.from, block.name.to)
    const sites = references.get(key) ?? []
    for (const site of sites.slice(0, 128)) {
      if (resolve(site)?.target?.from !== block.fn.from) continue
      const name = callerName(doc, site)
      const line = doc.lineAt(site.from).number
      if (!name || callers.some(item => item.line === line && item.name === name)) continue
      if (callers.length === 12) return { callers, partial: true }
      callers.push({ name, line })
    }
    return { callers, partial: sites.length > 128 }
  }

  return { record, find, sites: (name: string) => references.get(name) }
}
