import { invoke } from '@tauri-apps/api/core'
import type { SearchHit } from './search/search'

type DiskFile = { path: string; text: string }
type WorkspaceSource = { workspaceId: string; relativePath: string; searchHit?: SearchHit }
export type Source = 'open' | 'new' | WorkspaceSource
export type BufferState = DiskFile & Partial<WorkspaceSource> & {
  id: number
  initialText: string
  original: string
  startEditing?: true
}

export async function loadDocument(source: Source, id: number): Promise<BufferState | null> {
  const file = typeof source === 'object'
    ? await invoke<DiskFile>('open_workspace_file', { id: source.workspaceId, relativePath: source.relativePath })
    : await invoke<DiskFile | null>(source === 'new' ? 'create_file' : 'open_file')
  if (file === null) return null
  const { path, text } = file
  if (typeof path !== 'string' || !path || typeof text !== 'string' || (source === 'new' && text !== '')) {
    throw Error('Invalid file response.')
  }
  const buffer = { id, path, text, initialText: text, original: text }
  if (source === 'new') return { ...buffer, startEditing: true }
  return source === 'open' ? buffer : { ...buffer, ...source }
}

export async function reloadDocument(file: BufferState, reviewed: string): Promise<BufferState> {
  const { path, original, workspaceId, relativePath } = file
  const result = await invoke<DiskFile>('reload_active_file', {
    path, original, reviewed, workspaceId: workspaceId ?? null, relativePath: relativePath ?? null,
  })
  if (result?.path !== path || result.text !== reviewed) throw Error('Unexpected reload response.')
  return { id: file.id + 1, path, text: reviewed, original: reviewed, initialText: reviewed, workspaceId, relativePath }
}
