import { useEffect, useState } from 'react'

export type Depth = 'simple' | 'deep'
export type Preferences = {
  fontSize: number
  wrap: boolean
  depth: Depth
  autoExplain: boolean
  explorer: boolean
  panel: boolean
  explorerWidth: number
  panelWidth: number
  belowHeight: number
  map: boolean
  autosave: boolean
  formatOnSave: boolean
  authors: boolean
}
const switches = ['wrap', 'autoExplain', 'explorer', 'panel', 'map', 'autosave', 'formatOnSave', 'authors'] as const

export const limits = { fontSize: [11, 22], explorerWidth: [140, 420], panelWidth: [280, 620], belowHeight: [110, 700] } as const

export const defaults: Preferences = {
  fontSize: 13, wrap: true, depth: 'simple', autoExplain: true,
  explorer: true, panel: true, explorerWidth: 188, panelWidth: 380,
  belowHeight: 240, map: true, autosave: false, formatOnSave: false, authors: false,
}

/** Starting sizes changed once. Saved copies of the old ones were never a choice, so they move along. */
const layout = 2
const before: Record<string, unknown> = { wrap: false, explorerWidth: 232, panelWidth: 420 }

const key = 'glimpse.preferences'

export function clamp(name: keyof typeof limits, value: number) {
  const [low, high] = limits[name]
  return Math.round(Math.min(high, Math.max(low, value)))
}

export function readPreferences(raw: string | null): Preferences {
  const result = { ...defaults }
  try {
    const saved = JSON.parse(raw ?? '{}') as Record<string, unknown>
    if (saved.layout !== layout) for (const name in before) if (saved[name] === before[name]) delete saved[name]
    for (const name of Object.keys(limits) as Array<keyof typeof limits>) {
      const value = saved[name]
      if (typeof value === 'number' && Number.isFinite(value)) result[name] = clamp(name, value)
    }
    for (const name of switches) {
      const value = saved[name]
      if (typeof value === 'boolean') result[name] = value
    }
    if (saved.depth === 'simple' || saved.depth === 'deep') result.depth = saved.depth
  } catch {
    return { ...defaults }
  }
  return result
}

export function usePreferences() {
  const [preferences, set] = useState(() => readPreferences(localStorage.getItem(key)))
  useEffect(() => localStorage.setItem(key, JSON.stringify({ ...preferences, layout })), [preferences])
  return [preferences, (change: Partial<Preferences>) => set(current => ({ ...current, ...change }))] as const
}
