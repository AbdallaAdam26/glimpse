const system = 'ui-monospace, Menlo, monospace'

export const fonts = {
  system: { label: 'System', stack: system },
  menlo: { label: 'Menlo', stack: 'Menlo, ui-monospace, monospace' },
  monaco: { label: 'Monaco', stack: 'Monaco, ' + system },
  courier: { label: 'Courier', stack: 'Courier, "Courier New", ' + system },
}

export const spacing = {
  compact: { label: 'Compact', leading: '1.4' },
  standard: { label: 'Standard', leading: '1.65' },
  relaxed: { label: 'Relaxed', leading: '1.9' },
}

export type Typography = {
  fontFamily: keyof typeof fonts
  lineSpacing: keyof typeof spacing
  ligatures: boolean
}

export const standardType: Typography = { fontFamily: 'system', lineSpacing: 'standard', ligatures: false }

function option<T extends object>(options: T, value: unknown): value is keyof T {
  return typeof value === 'string' && Object.hasOwn(options, value)
}

export function readTypography(value: object): Typography | undefined {
  const fontFamily = 'fontFamily' in value ? value.fontFamily : standardType.fontFamily
  const lineSpacing = 'lineSpacing' in value ? value.lineSpacing : standardType.lineSpacing
  const ligatures = 'ligatures' in value ? value.ligatures : standardType.ligatures
  if (!option(fonts, fontFamily) || !option(spacing, lineSpacing) || typeof ligatures !== 'boolean') return
  return { fontFamily, lineSpacing, ligatures }
}

export function storedTypography({ fontFamily, lineSpacing, ligatures }: Typography) {
  return {
    ...(fontFamily !== standardType.fontFamily && { fontFamily }),
    ...(lineSpacing !== standardType.lineSpacing && { lineSpacing }),
    ...(ligatures && { ligatures }),
  }
}

export function applyTypography({ fontFamily, lineSpacing, ligatures }: Typography) {
  const style = document.documentElement.style
  style.setProperty('--glimpse-code-font', fonts[fontFamily].stack)
  style.setProperty('--glimpse-code-leading', spacing[lineSpacing].leading)
  style.setProperty('--glimpse-code-ligatures', ligatures ? 'normal' : 'none')
}
