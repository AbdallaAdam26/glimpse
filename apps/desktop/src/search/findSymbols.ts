import { matchesSearchPath } from '../editor/searchPath'
import type { SymbolFilter } from '../editor/symbolFilter'
import { workspaceScan } from '../folders/workspaceScan'
import type { MatchFilters, SearchReport, SymbolMatch } from './search'

type Candidates = {
  files: { relativePath: string; text: string }[]
  truncated: boolean
  skipped: number
}

const limit = 100

export async function findSymbols(
  id: string, query: string, pathContains: string, kind: SymbolFilter, { ignoreCase, exactName }: MatchFilters, current: () => boolean,
): Promise<SearchReport | undefined> {
  const args = { id, query, ...(ignoreCase && { ignoreCase }), ...(pathContains !== '' && { pathContains }) }
  const { files, truncated, skipped } = await workspaceScan<Candidates>('workspace_symbol_candidates', args, current)
  if (!current()) return
  const matches: SymbolMatch[] = []
  const results = { matches, truncated, skipped, unparsed: 0, limited: false }
  const candidates = files.filter(file => matchesSearchPath(file.relativePath, pathContains))
  if (candidates.length !== files.length) results.truncated = true
  if (!candidates.length) return results
  const { workspaceSymbols } = await import('../editor/workspaceSymbols')
  for (const [index, file] of candidates.entries()) {
    if (index) await new Promise(resolve => setTimeout(resolve, 0))
    if (!current()) return
    const { relativePath, text } = file
    let parsed
    try {
      parsed = workspaceSymbols(relativePath, text, query, kind, ignoreCase, exactName)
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
      results.limited = parsed.matches.length > remaining || parsed.truncated || index + 1 < candidates.length
      break
    }
  }
  return results
}
