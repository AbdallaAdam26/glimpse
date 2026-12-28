import type { ReaderDisplay } from './editor/readerDisplay'

export type TabWidths = NonNullable<ReaderDisplay['tabWidths']>
export const widths = [2, 4, 8] as const
export const labels = {
  default: 'Default', javascript: 'JavaScript', typescript: 'TypeScript', python: 'Python', rust: 'Rust',
}
export const languages = Object.keys(labels) as (keyof TabWidths)[]

export function validTabWidths(value: unknown): value is TabWidths {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.entries(value).every(([key, width]) => Object.hasOwn(labels, key) && widths.includes(width))
}

export function tabSummary(tabs: TabWidths = {}) {
  return languages.filter(key => key === 'default' || tabs[key] !== undefined)
    .map(key => labels[key] + ' ' + (tabs[key] ?? 4)).join(' · ')
}
