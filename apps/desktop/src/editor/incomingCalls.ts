import type { BlockContext } from './blockContext'
import { callerExcerpt, maxCallerSites } from './callerSites'

type Site = { name: string, line: number, excerpt: string }

export function incomingCalls(block: BlockContext): { sites: Site[], partial: boolean } {
  const sites: Site[] = []
  let partial = !!block.partial
  for (const { name, line, excerpt } of block.callers ?? []) {
    if (!name.trim() || !Number.isSafeInteger(line) || line < 1) {
      partial = true
      continue
    }
    if (sites.some(site => site.name === name && site.line === line)) continue
    sites.push({ name, line, excerpt: callerExcerpt(excerpt ?? '') })
    sites.sort((a, b) => a.line - b.line)
    if (sites.length > maxCallerSites) {
      sites.pop()
      partial = true
    }
  }
  return { sites, partial }
}
