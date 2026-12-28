export type Match = { relativePath: string; line: number; column: number; preview: string }
export type Results = { matches: Match[]; truncated: boolean; skipped: number }
export type SearchHit = { requestId: number; query: string; line: number; column: number }
export type OpenMatch = (id: string, match: Match, query: string) => boolean | Promise<boolean>

export type WorkspaceFile = { id: string; relativePath: string; openMatch: OpenMatch }

export function queryError(query: string) {
  if (!query) return 'Enter text to search for.'
  if (/[\r\n]/.test(query)) return 'Search for one line at a time.'
  if (/[\0\uD800-\uDFFF]/u.test(query)) return 'Use valid text without null characters.'
  if (new TextEncoder().encode(query).length > 128) return 'Use at most 128 UTF-8 bytes.'
  return ''
}
