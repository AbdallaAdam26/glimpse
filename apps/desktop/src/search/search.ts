import type { Site } from '../context/workspace/scan'
export type { TargetRequest as SearchHit } from '../editor/textTarget'

export type SearchOptions = { ignoreCase?: true; wholeWord?: true }
export type MatchFilters = SearchOptions & { exactName?: true }
type Position = { relativePath: string; line: number; column: number }
export type Match = Position & { preview: string; matched?: string }
export type SymbolMatch = Position & { name: string; kind: string }
export type SearchMatch = Match | SymbolMatch
export type Results<T = Match> = { matches: T[]; truncated: boolean; skipped: number }
export type SearchReport = Results<SearchMatch> & { unparsed?: number; limited?: boolean }
export type OpenMatch = (id: string, match: SearchMatch, query: string, wholeWord?: boolean) => boolean | Promise<boolean>

export type OpenCaller = (site: Site, reviewed: string, signal: AbortSignal) => Promise<boolean>
export type WorkspaceFile = {
  id: string
  relativePath: string
  openCaller: OpenCaller
  openPeek?: (relativePath: string, imported: string) => void
}

export function queryError(query: string) {
  if (!query) return 'Enter text to search for.'
  if (/[\r\n]/.test(query)) return 'Search for one line at a time.'
  if (/[\0\uD800-\uDFFF]/u.test(query)) return 'Use valid text without null characters.'
  if (new TextEncoder().encode(query).length > 128) return 'Use at most 128 UTF-8 bytes.'
  return ''
}
