export const codeKeys = [
  'keyword', 'function', 'variable', 'parameter', 'property', 'type', 'class',
  'string', 'number', 'comment', 'operator', 'punctuation', 'constant',
] as const

export type CodeKey = typeof codeKeys[number]
export type TokenStyle = { bold: boolean; italic: boolean }
export type Styles = Partial<Record<CodeKey, TokenStyle>>

export function isCodeKey(key: string): key is CodeKey {
  return codeKeys.some(name => name === key)
}

export const styleParents = { class: 'type', parameter: 'variable' } as const

export function defaultStyle(key: CodeKey, styles: Styles): TokenStyle {
  if (key === 'class' || key === 'parameter') {
    const inherited = styles[styleParents[key]]
    if (inherited) return inherited
  }
  return { bold: false, italic: key === 'comment' }
}

export function styleVariables(styles: Styles) {
  const properties: Record<string, string> = {}
  for (const key of codeKeys) {
    const style = styles[key] ?? defaultStyle(key, styles)
    properties['--' + key + '-weight'] = style.bold ? 'bold' : 'normal'
    properties['--' + key + '-style'] = style.italic ? 'italic' : 'normal'
  }
  return properties
}

type StyleKey = 'darkStyles' | 'lightStyles'
export type StyleSettings = Partial<Record<StyleKey, Styles>>

export function styleKey(theme: 'dark' | 'light'): StyleKey {
  return theme === 'dark' ? 'darkStyles' : 'lightStyles'
}

export function validStyles(value: unknown): value is Styles {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.entries(value).every(([key, entry]) => isCodeKey(key) && entry && typeof entry === 'object' &&
      !Array.isArray(entry) && Object.keys(entry).length === 2 &&
      typeof entry.bold === 'boolean' && typeof entry.italic === 'boolean')
}

export function withStyle<T extends StyleSettings>(settings: T, theme: 'dark' | 'light', key: CodeKey, value?: TokenStyle) {
  const property = styleKey(theme)
  const styles = { ...settings[property] }
  const fixed = !Object.hasOwn(styleParents, key)
  const base = defaultStyle(key, styles)
  if (!value || (fixed && base.bold === value.bold && base.italic === value.italic)) delete styles[key]
  else styles[key] = value
  const next = { ...settings }
  if (Object.keys(styles).length) next[property] = styles
  else delete next[property]
  return next
}
