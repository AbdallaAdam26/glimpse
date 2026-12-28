import { workspaceScan } from '../folders/workspaceScan'
import type { SearchReport, SymbolMatch } from './search'

type Candidates = {
  files: { relativePath: string; text: string }[]
  truncated: boolean
  skipped: number
}

const limit = 100

export async function findSymbols(id: string, query: string, current: () => boolean): Promise<SearchReport | undefined> {
  const { files, truncated, skipped } = await workspaceScan<Candidates>('workspace_symbol_candidates', { id, query }, current)
  if (!current()) return
  const matches: SymbolMatch[] = []
  const results = { matches, truncated, skipped, unparsed: 0, limited: false }
  if (!files.length) return results
  const { workspaceSymbols } = await import('../editor/workspaceSymbols')
  for (const [index, file] of files.entries()) {
    if (index) await new Promise(resolve => setTimeout(resolve, 0))
    if (!current()) return
    const { relativePath, text } = file
    let parsed
    try {
      parsed = workspaceSymbols(relativePath, text, query)
    } catch {
      parsed = null
    }
    if (!parsed) {
      results.unparsed++
      continue
    }
    if (parsed.truncated) results.truncated = true
    const remaining = limit - matches.length
    for (const symbol of parsed.matches.slice(0, remaining)) matches.push({ relativePath, ...symbol })
    if (matches.length === limit) {
      results.limited = parsed.matches.length > remaining || parsed.truncated || index + 1 < files.length
      break
    }
  }
  return results
}
