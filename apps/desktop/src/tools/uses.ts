import { invoke } from '@tauri-apps/api/core'
import type { Group } from '../below/Places'
import { toPath, type Diagnostic, type Location } from './protocol'

const levels = { 1: 'error', 2: 'warning', 3: 'info', 4: 'hint' } as const

export function problemGroups(problems: ReadonlyMap<string, readonly Diagnostic[]>, relative: (path: string) => string | undefined): Group[] {
  return [...problems].map(([path, list]) => {
    const label = relative(path)
    return {
      path, label: label ?? path, outside: label === undefined,
      spots: [...list].sort((a, b) => (a.severity ?? 1) - (b.severity ?? 1) || a.range.start.line - b.range.start.line).map(({ range, message, severity = 1, source }) => ({
        line: range.start.line + 1, column: range.start.character + 1, text: message.split('\n')[0], level: levels[severity], about: source,
      })),
    }
  }).sort((a, b) => a.label.localeCompare(b.label))
}

/** Uses of a name with the line each one is on. Open files show what is in the editor. */
export async function useGroups(folder: string, places: Location[], relative: (path: string) => string | undefined, opened: (path: string) => string | undefined): Promise<Group[]> {
  const byFile = new Map<string, Location[]>()
  for (const place of places) byFile.set(toPath(place.uri), [...byFile.get(toPath(place.uri)) ?? [], place])
  return Promise.all([...byFile].map(async ([path, list]) => {
    const label = relative(path)
    const text = opened(path) ?? (label === undefined ? '' : await invoke<{ text: string }>('peek_workspace_file', { id: folder, relativePath: label }).then(file => file.text, () => ''))
    const rows = text.split(/\r\n?|\n/)
    return {
      path, label: label ?? path, outside: label === undefined,
      spots: list.map(({ range: { start } }) => ({ line: start.line + 1, column: start.character + 1, text: rows[start.line]?.trim().slice(0, 200) ?? '' })),
    }
  }))
}
