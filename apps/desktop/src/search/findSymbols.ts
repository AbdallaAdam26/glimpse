import { invoke } from '@tauri-apps/api/core'
import type { SearchResults, SymbolMatch } from './search'

type Candidates = {
  files: { relativePath: string; text: string }[]
  truncated: boolean
  skipped: number
}

const limit = 100

export async function findSymbols(id: string, query: string, current: () => boolean): Promise<SearchResults | undefined> {
  const { files, truncated, skipped } = await invoke<Candidates>('workspace_symbol_candidates', { id, query })
  if (!current()) return
  const matches: SymbolMatch[] = []
  const results = { matches, truncated, skipped, unparsed: 0, limited: false }
  if (!files.length) return results
  const { workspaceSymbols } = await import('../editor/workspaceSymbols')
  for (const [index, file] of files.entries()) {
    if (index) await new Promise(resolve => setTimeout(resolve, 0))
    if (!current()) return
    const { relativePath, text } = file
    const parsed = workspaceSymbols(relativePath, text, query)
    if (!parsed) {
      results.unparsed++
      continue
    }
    if (parsed.truncated) results.truncated = true
    for (const symbol of parsed.matches) {
      if (matches.length === limit) {
        results.limited = true
        return results
      }
      matches.push({ relativePath, ...symbol })
    }
  }
  return results
}
