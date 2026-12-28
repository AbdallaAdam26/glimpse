import { invoke } from '@tauri-apps/api/core'

type Scan = 'workspace_overview' | 'workspace_files' | 'search_workspace' | 'workspace_symbol_candidates'

const searches = new Set<Promise<void>>()
let overview: Promise<void> | undefined

export async function workspaceScan<T>(command: Scan, args: { id: string; query?: string }, current: () => boolean) {
  const guide = command === 'workspace_overview'
  while (overview || (guide && searches.size)) {
    await (overview ?? Promise.all(searches))
    if (!current()) throw new Error('Folder request canceled.')
  }
  const result = invoke<T>(command, args)
  const done = result.then(() => {}, () => {})
  if (guide) overview = done
  else searches.add(done)
  try {
    return await result
  } finally {
    if (guide) overview = undefined
    else searches.delete(done)
  }
}
