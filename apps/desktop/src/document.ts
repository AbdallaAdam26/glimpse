import { invoke } from '@tauri-apps/api/core'
import type { Level } from './editor/reading'
import type { TextTarget } from './editor/textTarget'
import type { SearchHit } from './search/search'

type DiskFile = { path: string; text: string }
type WorkspaceSource = { workspaceId: string; relativePath: string; searchHit?: SearchHit }
type CallerReview = { path: string; specifier: string; reviewed: string; signal: AbortSignal }
export type Source = 'open' | 'new' | (WorkspaceSource & { caller?: CallerReview; imported?: string })
export type BufferState = DiskFile & Partial<WorkspaceSource> & {
  id: number
  initialText: string
  original: string
  startEditing?: true
  peekPosition?: TextTarget & { level?: Level }
}

async function openWorkspace({ workspaceId: id, relativePath, caller }: WorkspaceSource & { caller?: CallerReview }) {
  if (!caller) return invoke<DiskFile>('open_workspace_file', { id, relativePath })
  const { signal, path, specifier, reviewed } = caller
  signal.throwIfAborted()
  const file = await invoke<DiskFile>('open_workspace_caller', { id, path, relativePath, specifier, reviewed })
  if (file?.text !== reviewed) throw Error('The caller changed. Search again.')
  return file
}

async function resolvePeek({ path, text }: DiskFile, relativePath: string, imported: string) {
  if (!path.replaceAll('\\', '/').endsWith('/' + relativePath)) return
  try {
    const { findExportTarget } = await import('./editor/exports')
    const target = findExportTarget(text, relativePath, imported)
    return target ?? undefined
  } catch {
    return undefined
  }
}

export async function loadDocument(source: Source, id: number): Promise<BufferState | null> {
  const file = typeof source === 'object'
    ? await openWorkspace(source)
    : await invoke<DiskFile | null>(source === 'new' ? 'create_file' : 'open_file')
  if (file === null) return null
  const { path, text } = file
  if (typeof path !== 'string' || !path || typeof text !== 'string' || (source === 'new' && text !== '')) {
    throw Error('Invalid file response.')
  }
  const buffer = { id, path, text, initialText: text, original: text }
  if (source === 'new') return { ...buffer, startEditing: true }
  if (source === 'open') return buffer
  const { workspaceId, relativePath, searchHit } = source
  const peekPosition = source.imported ? await resolvePeek(file, relativePath, source.imported) : undefined
  return { ...buffer, workspaceId, relativePath, searchHit, peekPosition }
}

export async function reloadDocument(file: BufferState, reviewed: string): Promise<BufferState> {
  const { path, original, workspaceId, relativePath } = file
  const result = await invoke<DiskFile>('reload_active_file', {
    path, original, reviewed, workspaceId: workspaceId ?? null, relativePath: relativePath ?? null,
  })
  if (result?.path !== path || result.text !== reviewed) throw Error('Unexpected reload response.')
  return { id: file.id + 1, path, text: reviewed, original: reviewed, initialText: reviewed, workspaceId, relativePath }
}
