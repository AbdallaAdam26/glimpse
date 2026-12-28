import type { BlockContext } from '../blockContext'

export type Relationship = {
  kind: 'call' | 'import'
  label: string
  sites: Array<{ line: number, count: number, targetLine?: number, targetOffset?: number }>
  count: number
}

export function relationships(block: BlockContext) {
  const groups = new Map<string, Relationship>()
  for (const { kind, label, line, targetLine, targetOffset } of block.facts) {
    if (kind !== 'call' && kind !== 'import') continue
    const key = JSON.stringify([kind, label, targetLine, targetOffset])
    let group = groups.get(key)
    if (!group) {
      group = { kind, label, sites: [], count: 0 }
      groups.set(key, group)
    }
    group.count++
    const site = group.sites.find(site => site.line === line)
    if (site) site.count++
    else group.sites.push({ line, count: 1, targetLine, targetOffset })
  }
  return [...groups.values()]
}
