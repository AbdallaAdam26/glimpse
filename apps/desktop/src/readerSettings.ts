import type { ReaderDisplay } from './editor/readerDisplay'
import type { Level } from './editor/reading'

export type Settings = { defaultLevel: Level; fontSize: number; display: ReaderDisplay }

export const defaults: Settings = {
  defaultLevel: 3,
  fontSize: 14,
  display: { wrap: false, lineNumbers: 'absolute', activeLine: true, whitespace: 'off' },
}

export const sizes = Array.from({ length: 13 }, (_, index) => index + 12)

function validDisplay(value: unknown): value is ReaderDisplay {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 4
    && 'wrap' in value && typeof value.wrap === 'boolean'
    && 'activeLine' in value && typeof value.activeLine === 'boolean'
    && 'lineNumbers' in value && (value.lineNumbers === 'absolute' || value.lineNumbers === 'relative' || value.lineNumbers === 'off')
    && 'whitespace' in value && (value.whitespace === 'off' || value.whitespace === 'trailing' || value.whitespace === 'all')
}

export function readSettings(value: unknown): Settings | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  if (!('defaultLevel' in value) || !('fontSize' in value)) return
  const { defaultLevel, fontSize } = value
  if (defaultLevel !== 1 && defaultLevel !== 2 && defaultLevel !== 3 && defaultLevel !== 4) return
  if (typeof fontSize !== 'number' || !sizes.includes(fontSize)) return
  if (Object.keys(value).length !== ('display' in value ? 3 : 2)) return
  const display = 'display' in value ? value.display : defaults.display
  if (validDisplay(display)) return { defaultLevel, fontSize, display }
}

export function storedSettings({ defaultLevel, fontSize, display }: Settings) {
  const standard = defaults.display
  if (display.wrap === standard.wrap && display.lineNumbers === standard.lineNumbers &&
      display.activeLine === standard.activeLine && display.whitespace === standard.whitespace) {
    return { defaultLevel, fontSize }
  }
  return { defaultLevel, fontSize, display }
}
