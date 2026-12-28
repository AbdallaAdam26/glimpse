import { useLayoutEffect, useMemo, useSyncExternalStore } from 'react'
import { styleKey, styleVariables } from './tokenStyles'
import { warnings } from './contrast'
import { effective, variables, type Settings } from './palette'

const media = window.matchMedia('(prefers-color-scheme: dark)')
function subscribe(update: () => void) {
  media.addEventListener('change', update)
  return () => media.removeEventListener('change', update)
}

export function useTheme(settings: Settings) {
  const dark = useSyncExternalStore(subscribe, () => media.matches)
  const theme = settings.mode === 'system' ? dark ? 'dark' : 'light' : settings.mode
  const colors = useMemo(() => effective(settings, theme), [settings, theme])
  const styles = settings[styleKey(theme)]
  const issues = useMemo(() => warnings(colors), [colors])
  useLayoutEffect(() => {
    const root = document.documentElement
    root.toggleAttribute('data-low-contrast', issues.length > 0)
    root.dataset.theme = theme
    root.style.colorScheme = theme
    const properties = { ...variables(colors), ...styleVariables(styles ?? {}) }
    for (const [key, value] of Object.entries(properties)) {
      root.style.setProperty(key, value)
    }
  }, [colors, styles, theme, issues])
  return { theme, colors, styles, issues }
}
