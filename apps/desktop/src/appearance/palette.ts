import { codeKeys, validStyles, type StyleSettings } from './tokenStyles'

const midnight = {
  bg: '#111316', panel: '#181b1f', ink: '#d9dce2', dim: '#a3acb7', line: '#292e35',
  accent: '#9cc5fe', selection: '#304663',
  keyword: '#c5a5eb', function: '#9cc5fe', variable: '#d9dce2', property: '#d9dce2',
  type: '#87cbcc', string: '#e8bb8c', number: '#e3a9a2', comment: '#a3acb7',
  operator: '#d9dce2', constant: '#e3a9a2',
  diagramBg: '#101010', nodeBg: '#3f1919', nodeLabel: '#ffa0a0', connector: '#8a8a8a', activePath: '#99bcfa',
}

export type Field = keyof typeof midnight
export type Colors = Record<Field, string>
export type Theme = 'light' | 'dark'
export type Settings = StyleSettings & { mode: Theme | 'system'; dark: Partial<Colors>; light: Partial<Colors> }
export const defaults: Settings = { mode: 'dark', dark: {}, light: {} }

export const palettes: Record<Theme, Colors> = {
  dark: midnight,
  light: {
    bg: '#fcfcfd', panel: '#f3f4f6', ink: '#23262e', dim: '#5b6270', line: '#dce0e6',
    accent: '#2459a4', selection: '#ccdefa',
    keyword: '#723c99', function: '#2459a4', variable: '#262c37', property: '#454f6c',
    type: '#365c80', string: '#914814', number: '#a03749', comment: '#606979',
    operator: '#434958', constant: '#913655',
    diagramBg: '#f6f7f9', nodeBg: '#f6e4e4', nodeLabel: '#832f3e', connector: '#747d8b', activePath: '#235ba7',
  },
}

export const surfaceKeys = ['bg', 'panel', 'ink', 'dim', 'line', 'accent', 'selection'] as const

export const groups = [
  ['Surface', surfaceKeys],
  ['Code', codeKeys],
  ['Diagram', ['diagramBg', 'nodeBg', 'nodeLabel', 'connector', 'activePath']],
] as const

export const labels: Colors = {
  bg: 'Background', panel: 'Panel', ink: 'Text', dim: 'Muted text', line: 'Border',
  accent: 'Accent', selection: 'Selection', keyword: 'Keyword', function: 'Function',
  variable: 'Variable', property: 'Property', type: 'Type', string: 'String', number: 'Number',
  comment: 'Comment', operator: 'Operator', constant: 'Constant', diagramBg: 'Diagram background',
  nodeBg: 'Node background', nodeLabel: 'Node label', connector: 'Connector', activePath: 'Active path',
}

export const fields = Object.keys(midnight) as Field[]
export const hex = (value: unknown) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)

export function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function valid(value: unknown): value is Settings {
  return record(value) && Object.keys(value).every(key => ['mode', 'dark', 'light', 'darkStyles', 'lightStyles'].includes(key)) &&
    (!('darkStyles' in value) || validStyles(value.darkStyles)) &&
    (!('lightStyles' in value) || validStyles(value.lightStyles)) &&
    (value.mode === 'light' || value.mode === 'dark' || value.mode === 'system') &&
    [value.light, value.dark].every(map => record(map) &&
      Object.entries(map).every(([key, color]) => Object.hasOwn(midnight, key) && hex(color)))
}

export function effective(settings: Settings, theme: Theme) {
  const colors = { ...palettes[theme] }
  for (const key of fields) {
    const color = settings[theme][key]
    if (color && hex(color)) colors[key] = color
  }
  return colors
}

export function variables(colors: Colors) {
  return Object.fromEntries(fields.map(key => [
    '--' + key.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase()), colors[key],
  ]))
}
