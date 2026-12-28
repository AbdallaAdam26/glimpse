import { matchesSearchPath } from '../editor/searchPath'
import { workspaceScan } from '../folders/workspaceScan'
import { queryError, type Results, type SearchOptions } from './search'

export async function findText(id: string, query: string, options: SearchOptions, pathContains: string, current: () => boolean) {
  const args = { id, query, ...options, ...(pathContains !== '' && { pathContains }) }
  const result = await workspaceScan<Results>('search_workspace', args, current)
  const checkSpelling = options.ignoreCase || options.wholeWord
  if (!current() || (!pathContains && !checkSpelling)) return result
  const matches = result.matches.filter(({ relativePath, matched, preview }) => {
    if (typeof relativePath !== 'string' || !matchesSearchPath(relativePath, pathContains)) return false
    return !checkSpelling || (typeof matched === 'string' && !queryError(matched) && preview.includes(matched) &&
      (options.ignoreCase || matched === query))
  })
  return { ...result, matches, truncated: result.truncated || matches.length !== result.matches.length }
}
