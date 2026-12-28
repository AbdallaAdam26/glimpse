import { workspaceScan } from '../folders/workspaceScan'
import { queryError, type Results, type SearchOptions } from './search'

export async function findText(id: string, query: string, options: SearchOptions, current: () => boolean) {
  const result = await workspaceScan<Results>('search_workspace', { id, query, ...options }, current)
  if (!current() || (!options.ignoreCase && !options.wholeWord)) return result
  const matches = result.matches.filter(({ matched, preview }) =>
    typeof matched === 'string' && !queryError(matched) && preview.includes(matched) &&
    (options.ignoreCase || matched === query))
  return { ...result, matches, truncated: result.truncated || matches.length !== result.matches.length }
}
