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
}

export const limits = { fontSize: [11, 22], explorerWidth: [160, 420], panelWidth: [280, 620] } as const

const defaults: Preferences = {
  fontSize: 13, wrap: false, depth: 'simple', autoExplain: true,
  explorer: true, panel: true, explorerWidth: 232, panelWidth: 420,
}

const key = 'glimpse.preferences'

export function clamp(name: keyof typeof limits, value: number) {
  const [low, high] = limits[name]
  return Math.round(Math.min(high, Math.max(low, value)))
}

export function readPreferences(raw: string | null): Preferences {
  const result = { ...defaults }
  try {
    const saved = JSON.parse(raw ?? '{}') as Record<string, unknown>
    for (const name of Object.keys(limits) as Array<keyof typeof limits>) {
      const value = saved[name]
      if (typeof value === 'number' && Number.isFinite(value)) result[name] = clamp(name, value)
    }
    for (const name of ['wrap', 'autoExplain', 'explorer', 'panel'] as const) {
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
  useEffect(() => localStorage.setItem(key, JSON.stringify(preferences)), [preferences])
  return [preferences, (change: Partial<Preferences>) => set(current => ({ ...current, ...change }))] as const
}
