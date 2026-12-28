import { invoke } from '@tauri-apps/api/core'
import type { ReadingPosition } from '../editor/readingPosition'

export type Pin = { path: string; position?: ReadingPosition }
export type Snapshot = { revision: string; pins: Pin[] }
export const pinLimit = 12

function checked(value: Snapshot): Snapshot {
  if (typeof value?.revision !== 'string' || !Array.isArray(value.pins) || value.pins.length > pinLimit) {
    throw Error('Invalid workspace pin snapshot.')
  }
  const paths = new Set<string>()
  const pins = value.pins.map(item => {
    const path = item?.path
    if (typeof path !== 'string' || Object.keys(item).some(key => key !== 'path' && key !== 'position') ||
      /[\\:\p{Cc}\p{Cs}]/u.test(path) || paths.has(path) ||
      path.split('/').some(part => !part || part === '.' || part === '..')) {
      throw Error('Invalid workspace pin path.')
    }
    paths.add(path)
    if (!('position' in item)) return { path }
    const pos = item.position
    if (!pos || Object.keys(pos).length !== 3 || !Number.isSafeInteger(pos.line) || pos.line < 1 || !Number.isSafeInteger(pos.column) ||
      pos.column < 1 || ![1, 2, 3, 4].includes(pos.level)) throw Error('Invalid pin position.')
    return { path, position: { line: pos.line, column: pos.column, level: pos.level } }
  })
  return { revision: value.revision, pins }
}

export function loadPins(id: string) {
  return invoke<Snapshot>('load_workspace_pins', { id }).then(checked)
}

export function savePins(id: string, revision: string, pins: Pin[]) {
  return invoke<Snapshot>('save_workspace_pins', { id, revision, pins }).then(checked)
}
