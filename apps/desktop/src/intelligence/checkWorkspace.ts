import { invoke } from '@tauri-apps/api/core'
import { accessPolicy } from './accessPolicy'
import { matchesWorkspace, type AccessWorkspace } from './accessWorkspace'

export type ReviewWorkspace = AccessWorkspace & { path: string }

export async function checkWorkspace({ id, path, relativePath }: ReviewWorkspace) {
  if (!matchesWorkspace(path, { id, relativePath })) return null
  try {
    return accessPolicy(await invoke<unknown>('explanation_preflight', { id, path, relativePath }))
  } catch {
    return null
  }
}
