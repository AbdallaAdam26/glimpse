import { invoke, isTauri } from '@tauri-apps/api/core'

type Selection = { name: string; id: string }
export type Location = { id: string; trail: Array<{ name: string; relativePath: string }> }

export async function pickFolder(): Promise<Location | null> {
  if (!isTauri()) throw Error('Folder access requires the desktop app. Start it with npm run tauri:dev.')
  const root = await invoke<Selection | null>('open_workspace')
  return root && { id: root.id, trail: [{ name: root.name, relativePath: '' }] }
}
