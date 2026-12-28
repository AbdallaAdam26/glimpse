import type { Text } from '@codemirror/state'
import { completeBlock } from './completeBlock'
import type { Node, Tree } from './enclosing'
import { visitSymbols, type OutlineItem } from './outline'

type Entry = { from: number, to: number, item: OutlineItem, parent?: Entry }

function declarationStart(name: Node, from: number) {
  const declaration = name.parent
  if (!declaration) return
  if (name.name === 'VariableDefinition' && from === name.from) {
    if (declaration.name !== 'VariableDeclaration') return
    let before = name.prevSibling
    while (before?.name.endsWith('Comment')) before = before.prevSibling
    if (before?.name === ',') return from
  }
  const wrapper = declaration.parent
  if (wrapper && ['ExportDeclaration', 'AmbientDeclaration', 'DecoratedStatement', 'AttributeItem'].includes(wrapper.name)) {
    return wrapper.from
  }
  return Math.min(from, declaration.from)
}

export function symbolIndex(doc: Text, tree: Tree) {
  if (doc.length !== tree.length || !completeBlock(tree.topNode)) return
  const entries: Entry[] = []
  let invalid = false
  visitSymbols(doc, tree, (item, start, to, name) => {
    if (invalid) return
    const from = declarationStart(name, start)
    if (from === undefined || name.name === '[') return
    let parent = entries.at(-1)
    while (parent && parent.to <= from) parent = parent.parent
    if (entries.length >= 2048 || item.name.length > 256 || /[\r\n\0]/.test(item.name) ||
        (parent && (from <= parent.from || to > parent.to))) {
      invalid = true
      return
    }
    entries.push({ from, to, item, parent })
  })
  if (invalid) return
  return (head: number) => {
    const line = doc.lineAt(head)
    const indent = doc.sliceString(line.from, Math.min(line.to, line.from + 512)).search(/\S/)
    const pos = Math.max(head, line.from + indent)
    let low = 0, high = entries.length
    while (low < high) {
      const mid = (low + high) >>> 1
      if (entries[mid].from <= pos) low = mid + 1
      else high = mid
    }
    const trail: OutlineItem[] = []
    if (!low) return trail
    for (let entry = entries.at(low - 1); entry; entry = entry.parent) {
      if (pos < entry.to || pos === entry.to && pos === line.to) trail.push(entry.item)
    }
    return trail.reverse()
  }
}
