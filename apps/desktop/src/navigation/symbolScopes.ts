import type { OutlineItem } from '../editor/outline'

export function scopedSymbols(items: OutlineItem[]) {
  const parents: OutlineItem[] = []
  return items.map(item => {
    while (parents.length) {
      const parent = parents.at(-1)!
      if (parent.endLine > item.endLine || (parent.endLine === item.endLine && parent.line < item.line)) break
      parents.pop()
    }
    const scope = parents.map(parent => parent.name)
    if (item.endLine > item.line) parents.push(item)
    return { item, scope }
  })
}
