import { hex, record, surfaceKeys, type Colors, type Settings, type Theme } from './palette'
import { codeKeys, isCodeKey, validStyles, withStyle, type Styles } from './tokenStyles'

type Import = { colors: Partial<Colors>; styles: Styles; skipped: number }

function validImport(value: unknown): value is Import {
  return record(value) && Object.keys(value).length === 3 &&
    typeof value.skipped === 'number' && Number.isSafeInteger(value.skipped) && value.skipped >= 0 &&
    validStyles(value.styles) && record(value.colors) &&
    Object.entries(value.colors).every(([key, color]) =>
      (isCodeKey(key) || surfaceKeys.some(name => name === key)) && hex(color))
}

export function mergeVSCodeTheme(current: Settings, theme: Theme, value: unknown) {
  if (!validImport(value)) throw Error('Invalid VS Code theme response.')
  const { colors, styles, skipped } = value
  const count = `Skipped ${skipped} unsupported ${skipped === 1 ? 'entry' : 'entries'}.`
  if (!Object.keys(colors).length && !Object.keys(styles).length) {
    return { draft: current, message: 'No supported colors or styles. ' + count }
  }
  let draft = { ...current, [theme]: { ...current[theme], ...colors } }
  for (const key of codeKeys) {
    if (styles[key]) draft = withStyle(draft, theme, key, styles[key])
  }
  return { draft, message: `Previewing ${theme} palette. ${count} Choose Apply to save.` }
}
